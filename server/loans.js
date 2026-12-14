import { z } from 'zod';
import { Item } from './models.js';
import { disabledOwners, requireUser } from './auth.js';

const dayMs = 86_400_000;
export const today = () => new Date().toISOString().slice(0, 10);
const period = z.strictObject({
  start: z.iso.date('Choose a valid start date.'),
  end: z.iso.date('Choose a valid end date.'),
  idPledgeAccepted: z.literal(true, 'Accept the ID card pledge to reserve this item.'),
});
const transition = z.union([
  z.strictObject({
    status: z.enum(['collected', 'returned']),
    handoverConfirmed: z.literal(true).optional(),
  }),
  z.strictObject({ status: z.literal('cancelled') }),
  z.strictObject({ pledgeReturned: z.literal(true) }),
]);
const conflict = 'The booking has changed. Refresh your loans and try again.';

// An uncollected reservation expires after its final day. The calendar stays
// correct even if the server was offline at midnight.
function statusOn(booking, day) {
  return booking.status === 'reserved' && booking.end < day ? 'cancelled' : booking.status;
}

export function activeSlots(bookings, day) {
  return bookings
    .filter((b) => ['reserved', 'collected'].includes(statusOn(b, day)))
    .map(({ start, end, status }) => ({ start, end, status }));
}

const contact = (user) => ({ id: user.id, name: user.name, email: user.email });

async function list(req, res) {
  const me = req.user._id;
  const items = await Item.find({ $or: [{ owner: me }, { 'bookings.borrower': me }] }).populate(
    'owner bookings.borrower',
    'name email',
  );
  const day = today();
  const loans = items.flatMap((item) =>
    item.bookings
      .filter((b) => item.owner._id.equals(me) || b.borrower._id.equals(me))
      .map((b) => ({
        id: b.id,
        itemId: item.id,
        title: item.title,
        image: item.image,
        location: item.location,
        start: b.start,
        end: b.end,
        status: statusOn(b, day),
        idPledgeAccepted: b.idPledgeAccepted,
        pledgeReturned: b.pledgeReturned,
        borrower: contact(b.borrower),
        owner: contact(item.owner),
      })),
  );
  loans.sort((a, b) => b.id.localeCompare(a.id));
  res.json({ loans });
}

async function reserve(req, res) {
  const { start, end, idPledgeAccepted } = period.parse(req.body);
  const day = today();
  if (
    start < day ||
    end < start ||
    Date.parse(end) - Date.parse(start) >= 14 * dayMs ||
    Date.parse(end) - Date.parse(day) > 90 * dayMs
  ) {
    return res
      .status(400)
      .json({ error: 'Choose 1–14 days starting today or later, ending within 90 days.' });
  }
  const target = { _id: req.params.id, archived: false };
  const item = await Item.findOne({ ...target, owner: { $nin: await disabledOwners() } }).select(
    'owner',
  );
  if (!item) return res.status(404).json({ error: 'Listing not found.' });
  if (item.owner.equals(req.user._id))
    return res.status(403).json({ error: 'You cannot borrow your own listing.' });

  // Date-only ISO strings sort chronologically. Inclusive ranges intersect when
  // each starts on or before the other's end. MongoDB rechecks this predicate
  // in the same operation as the push, so two competing requests cannot both win.
  const blocked = {
    $or: [
      { status: { $in: ['reserved', 'collected'] }, start: { $lte: end }, end: { $gte: start } },
      { status: 'collected', end: { $lt: day } },
    ],
  };
  const result = await Item.updateOne(
    {
      ...target,
      owner: { $ne: req.user._id },
      bookings: { $not: { $elemMatch: blocked } },
    },
    {
      $push: {
        bookings: { borrower: req.user._id, start, end, idPledgeAccepted, status: 'reserved' },
      },
    },
    { runValidators: true },
  );
  if (!result.modifiedCount)
    return res.status(409).json({ error: 'Those dates are unavailable. Try another date range.' });
  res.status(201).json({ ok: true });
}

// The borrower can confirm receipt even after the lender has archived the listing.
async function acknowledgePledge(item, booking, user, res) {
  if (!booking.borrower.equals(user._id)) {
    return res
      .status(403)
      .json({ error: 'Only the borrower can confirm getting their ID card back.' });
  }
  const match = {
    _id: booking._id,
    borrower: user._id,
    status: 'returned',
    idPledgeAccepted: true,
    pledgeReturned: { $ne: true },
  };
  const result = await Item.updateOne(
    { _id: item._id, bookings: { $elemMatch: match } },
    { $set: { 'bookings.$.pledgeReturned': true } },
  );
  if (!result.modifiedCount) {
    return res
      .status(409)
      .json({ error: 'There is no pending ID card confirmation for this loan.' });
  }
  res.json({ ok: true });
}

async function changeStatus(req, res) {
  const { status, handoverConfirmed, pledgeReturned } = transition.parse(req.body);
  const target = { _id: req.params.id };
  if (!pledgeReturned) target.archived = false;
  const item = await Item.findOne(target).select('owner bookings');
  const booking = item?.bookings.id(req.params.bookingId);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (pledgeReturned) return acknowledgePledge(item, booking, req.user, res);
  const owner = item.owner.equals(req.user._id);
  const borrower = booking.borrower.equals(req.user._id);
  if (!owner && !(borrower && status === 'cancelled')) {
    return res.status(403).json({ error: 'You cannot make this change.' });
  }
  const day = today();
  const expected = status === 'returned' ? 'collected' : 'reserved';
  if (statusOn(booking, day) !== expected) return res.status(409).json({ error: conflict });
  if (status === 'collected' && booking.start > day) {
    return res.status(409).json({ error: 'Collection starts on the first booked day.' });
  }
  // The lender confirms each physical exchange. The API accepts no card details.
  const confirmationRequired = booking.idPledgeAccepted && status !== 'cancelled';
  if (confirmationRequired && !handoverConfirmed) {
    return res
      .status(400)
      .json({ error: 'Confirm the ID card handover before updating this loan.' });
  }
  if (!confirmationRequired && handoverConfirmed) {
    return res.status(400).json({ error: 'This loan does not require a handover confirmation.' });
  }
  // A late return can overlap a later reservation. Never hand out one item twice.
  if (status === 'collected') {
    if (item.bookings.some((b) => b.status === 'collected')) {
      return res.status(409).json({
        error:
          'This item is still on loan. Mark the previous loan as returned before handing it over.',
      });
    }
    // Recheck in the write in case another handover happened after the read.
    target['bookings.status'] = { $ne: 'collected' };
  }
  const result = await Item.updateOne(
    {
      ...target,
      bookings: { $elemMatch: { _id: booking._id, status: expected } },
    },
    { $set: { 'bookings.$.status': status } },
    { runValidators: true },
  );
  if (!result.modifiedCount) return res.status(409).json({ error: conflict });
  res.json({ ok: true });
}

export function loanRoutes(api) {
  api.get('/loans', requireUser, list);
  api.post('/items/:id/bookings', requireUser, reserve);
  api.patch('/items/:id/bookings/:bookingId', requireUser, changeStatus);
}
