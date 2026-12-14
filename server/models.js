import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const userRef = { type: Schema.Types.ObjectId, ref: 'User', required: true };
export const categories = ['Electronics', 'Photography', 'Music', 'Sports', 'Outdoors', 'Study'];
export const conditions = ['Like new', 'Good', 'Well used'];
export const presets = [
  'camera',
  'headphones',
  'guitar',
  'projector',
  'ball',
  'tent',
  'calculator',
  'bike',
  'speaker',
  'tripod',
  'keyboard',
  'backpack',
];

const user = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    saved: [{ type: Schema.Types.ObjectId, ref: 'Item' }],
  },
  { timestamps: true },
);

const session = new Schema({
  _id: String, // SHA-256 digest of the browser cookie
  user: userRef,
  expiresAt: { type: Date, required: true, expires: 0 },
});

const booking = new Schema(
  {
    borrower: userRef,
    start: { type: String, required: true },
    end: { type: String, required: true },
    // Older loans have no agreement. Every new reservation requires explicit acceptance.
    idPledgeAccepted: { type: Boolean, default: false },
    pledgeReturned: { type: Boolean, default: false },
    status: {
      type: String,
      required: true,
      enum: ['reserved', 'collected', 'returned', 'cancelled'],
      default: 'reserved',
    },
  },
  { timestamps: true },
);

// The calendar lives on its item so a single MongoDB write can check and reserve dates.
const item = new Schema(
  {
    title: { type: String, required: true, maxlength: 90 },
    description: { type: String, required: true, maxlength: 1500 },
    category: { type: String, enum: categories, required: true },
    condition: { type: String, enum: conditions, required: true },
    location: { type: String, required: true, maxlength: 100 },
    image: { type: String, required: true },
    owner: userRef,
    bookings: [booking],
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
);
item.index({ archived: 1, createdAt: -1 });
item.index({ owner: 1 });
item.index({ 'bookings.borrower': 1 });

export const User = model('User', user);
export const Session = model('Session', session);
export const Item = model('Item', item);
