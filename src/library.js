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

export async function api(path, method = 'GET', data) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      signal: AbortSignal.timeout(15000),
      ...(data && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
    });
  } catch {
    throw new Error(
      'Cannot reach CampusKit. Check your connection and refresh before trying again.',
    );
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body)
    throw Object.assign(new Error(body?.error || 'CampusKit is unavailable. Please try again.'), {
      status: res.status,
    });
  return body;
}

// One campus calendar for every browser. Keep date inputs and comparisons in ISO format.
export const today = () => new Date().toISOString().slice(0, 10);
export const shift = (day, n) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export const nice = (day) =>
  new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const period = ({ start, end }) => nice(start) + (start === end ? '' : ' – ' + nice(end));
export const lengthInDays = ({ start, end }) =>
  1 + (Date.parse(end) - Date.parse(start)) / 86400000;
export function available(item, dates, now = today()) {
  const { start, end } = dates || { start: now, end: now };
  return !item.busy.some(
    (b) => (b.start <= end && b.end >= start) || (b.status === 'collected' && b.end < now),
  );
}
export function validDates({ start, end }, now = today()) {
  return (
    start >= now && end >= start && end <= shift(now, 90) && lengthInDays({ start, end }) <= 14
  );
}

// Only suggest an alternative for a valid request that conflicts with an existing loan.
// Advancing both endpoints keeps the duration fixed. The 90-day horizon bounds the search.
export function suggestDates(item, range, now = today()) {
  if (!validDates(range, now) || available(item, range, now)) return null;
  if (item.busy.some((b) => b.status === 'collected' && b.end < now)) return null;

  const last = shift(now, 90);
  for (let offset = 1; offset <= 90; offset++) {
    const end = shift(range.end, offset);
    if (end > last) break;
    const candidate = { start: shift(range.start, offset), end };
    if (available(item, candidate, now)) return candidate;
  }
  return null;
}

export const initials = (name) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
export async function photoData(file) {
  if (
    !file ||
    file.size > 10000000 ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  )
    throw new Error('Choose a JPG, PNG or WebP under 10 MB.');
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('This photo could not be read. Try another one.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 960 / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  for (const quality of [0.86, 0.72, 0.55, 0.38]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length < 409600) return data;
  }
  throw new Error('This image is still too large. Try a smaller photo.');
}
