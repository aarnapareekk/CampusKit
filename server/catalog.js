import { z } from 'zod';
import { categories, conditions, presets, Item, User } from './models.js';
import { disabledOwners, profile, requireUser } from './auth.js';
import { activeSlots, today } from './loans.js';

// The browser sends a resized JPEG. Only accept local presets or bounded JPEG
// data URLs with a valid frame header, dimensions and start/end markers.
function validImage(image) {
  if (presets.includes(image)) return true;
  const prefix = 'data:image/jpeg;base64,';
  if (!image.startsWith(prefix) || image.length > prefix.length + 409600) return false;
  const data = image.slice(prefix.length);
  const bytes = Buffer.from(data, 'base64');
  if (
    bytes.length < 20 ||
    bytes.toString('base64') !== data ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    return false;
  let framed = false;
  for (let i = 2; i + 4 < bytes.length;) {
    if (bytes[i] !== 0xff) return false;
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length >= bytes.length - 2) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 11) return false;
      const height = bytes.readUInt16BE(i + 5);
      const width = bytes.readUInt16BE(i + 7);
      framed = width > 0 && height > 0 && width <= 4096 && height <= 4096;
    }
    if (marker === 0xda) return framed && length >= 8;
    i += 2 + length;
  }
  return false;
}

const listing = z.strictObject({
  title: z.string().trim().min(3).max(90),
  description: z.string().trim().min(10).max(1500),
  location: z.string().trim().min(2).max(100),
  category: z.enum(categories),
  condition: z.enum(conditions),
  image: z.string().refine(validImage, 'Choose a preset or a JPEG up to 300 KB.'),
});

function present(item, day) {
  const { title, description, category, condition, location, image, owner } = item;
  return {
    id: item.id,
    title,
    description,
    category,
    condition,
    location,
    image,
    owner: { id: owner.id, name: owner.name },
    busy: activeSlots(item.bookings, day),
  };
}

export function catalogRoutes(api) {
  api.get('/items', async (req, res) => {
    const items = await Item.find({ archived: false, owner: { $nin: await disabledOwners() } })
      .sort({ createdAt: -1, _id: -1 })
      .populate('owner', 'name');
    const day = today();
    res.json({ items: items.map((item) => present(item, day)) });
  });

  api.post('/items', requireUser, async (req, res) => {
    const item = await Item.create({ ...listing.parse(req.body), owner: req.user._id });
    await item.populate('owner', 'name');
    res.status(201).json({ item: present(item, today()) });
  });

  api.put('/saved/:itemId', requireUser, async (req, res) => {
    const { saved } = z.strictObject({ saved: z.boolean() }).parse(req.body);
    const id = req.params.itemId;
    if (
      saved &&
      !(await Item.exists({ _id: id, archived: false, owner: { $nin: await disabledOwners() } }))
    ) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    const update = saved ? { $addToSet: { saved: id } } : { $pull: { saved: id } };
    const user = await User.findByIdAndUpdate(req.user._id, update, { returnDocument: 'after' });
    res.json({ user: profile(user) });
  });

  api.delete('/items/:id', requireUser, async (req, res) => {
    const target = { _id: req.params.id, archived: false };
    const item = await Item.findOne(target).select('owner');
    if (!item) return res.status(404).json({ error: 'Listing not found.' });
    if (!item.owner.equals(req.user._id))
      return res.status(403).json({ error: 'Only the owner can remove a listing.' });
    // Archive and booking writes both check the item's latest state in MongoDB.
    const active = {
      $or: [{ status: 'collected' }, { status: 'reserved', end: { $gte: today() } }],
    };
    const result = await Item.updateOne(
      {
        ...target,
        owner: req.user._id,
        bookings: { $not: { $elemMatch: active } },
      },
      { $set: { archived: true } },
    );
    if (!result.modifiedCount)
      return res
        .status(409)
        .json({ error: 'Resolve all active loans before removing this listing.' });
    await User.updateMany({ saved: item._id }, { $pull: { saved: item._id } });
    res.json({ ok: true });
  });
}
