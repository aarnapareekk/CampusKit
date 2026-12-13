import { User, Item } from './models.js';
import { demoEmails, hashPassword } from './auth.js';

// The sample library belongs to fictional students. Seed only an empty database.
const examples = [
  [
    'camera',
    'Mirrorless Camera',
    'Photography',
    'Central Library',
    0,
    'A compact camera with a versatile zoom lens, battery, charger and padded strap. Bring your own SD card.',
  ],
  [
    'headphones',
    'Wireless Headphones',
    'Electronics',
    'Design Studio',
    1,
    'Soft over-ear headphones with noise cancellation. The carrying case and USB-C cable are included.',
  ],
  [
    'guitar',
    'Acoustic Guitar',
    'Music',
    'Music Room',
    0,
    'Six-string acoustic with a full-size body. Comes with a soft case, tuner and a spare pick.',
  ],
  [
    'projector',
    'Mini Projector',
    'Electronics',
    'Student Centre',
    1,
    'Portable projector for group presentations or movie night. Includes a power adapter and HDMI cable.',
  ],
  [
    'ball',
    'Basketball',
    'Sports',
    'Sports Complex',
    0,
    'Size 7 indoor and outdoor basketball. Please wipe it down after use.',
  ],
  [
    'tent',
    'Two-Person Tent',
    'Outdoors',
    'North Gate',
    1,
    'Easy-to-pitch dome tent, groundsheet, poles and pegs. Please pack it dry before returning.',
  ],
  [
    'calculator',
    'Scientific Calculator',
    'Study',
    'Central Library',
    0,
    'A non-programmable calculator with a protective cover for engineering and statistics classes.',
  ],
  [
    'bike',
    'Campus Bicycle',
    'Sports',
    'West Residence',
    1,
    'Medium frame with adjustable saddle, lights and a lock. Please bring your own helmet.',
  ],
  [
    'speaker',
    'Bluetooth Speaker',
    'Electronics',
    'Student Centre',
    0,
    'Portable speaker for club activities. Comes with a charging cable and wrist loop.',
  ],
  [
    'tripod',
    'Camera Tripod',
    'Photography',
    'Design Studio',
    1,
    'Adjustable aluminium tripod with a quick-release plate and carry bag. Fits a standard camera mount.',
  ],
  [
    'keyboard',
    'MIDI Keyboard',
    'Music',
    'Music Room',
    0,
    'Compact USB keyboard with 25 keys. Requires a laptop with music software and includes a USB cable.',
  ],
  [
    'backpack',
    'Hiking Backpack',
    'Outdoors',
    'North Gate',
    1,
    'A roomy 35-litre pack with padded shoulder straps, side pockets and a rain cover.',
  ],
];

export async function seed() {
  if ((await User.exists({})) || (await Item.exists({}))) return;
  const people = await User.create(
    await Promise.all(
      ['Maya Rao', 'Kabir Shah'].map(async (name, i) => ({
        name,
        email: demoEmails[i],
        passwordHash: await hashPassword('CampusKit42'),
      })),
    ),
  );
  const now = Date.now();
  await Item.insertMany(
    examples.map(([image, title, category, location, person, description], i) => ({
      image,
      title,
      category,
      location,
      description,
      owner: people[person]._id,
      condition: i % 3 === 1 ? 'Like new' : i === 4 ? 'Well used' : 'Good',
      createdAt: new Date(now - i * 60000),
    })),
  );
}
