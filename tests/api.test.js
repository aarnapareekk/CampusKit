import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { User, Item, Session } from '../server/models.js';

let db, server, base;
const password = 'testing-123!';
const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const range = (a, b) => ({ start: date(a), end: date(b) });
const reservation = (a, b) => ({ ...range(a, b), idPledgeAccepted: true });
const collect = { status: 'collected', handoverConfirmed: true };
const giveBack = { status: 'returned', handoverConfirmed: true };
const gear = {
  title: 'Pocket projector',
  description: 'HDMI cable included.',
  location: 'Library',
  category: 'Electronics',
  condition: 'Good',
  image: 'projector',
};

// Use a disposable mongod even if the developer has configured MONGODB_URI.
before(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri('campuskit_test'));
  await Promise.all([User.init(), Item.init(), Session.init()]);
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await db?.stop();
});

// Each client owns an independent cookie jar.
function client(cookie = '') {
  return async (path, method = 'GET', body, expected = 200) => {
    const headers = { cookie };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(base + path, {
      method,
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const data = await response.json();
    assert.equal(response.status, expected, [method, path, data.error].join(' '));
    if (expected >= 400) assert.deepEqual(Object.keys(data), ['error']);
    return { ...data, setCookie, cookie };
  };
}

let sequence = 0;
async function student() {
  const request = client();
  const email = 'student' + ++sequence + '@example.edu';
  const { user } = await request(
    '/register',
    'POST',
    { name: 'Test Student', email, password },
    201,
  );
  return { request, user };
}
async function listing() {
  const { request: owner, user } = await student();
  const { item } = await owner('/items', 'POST', gear, 201);
  return { owner, user, item, path: '/items/' + item.id, book: '/items/' + item.id + '/bookings' };
}

test('registration, login, revocation and server-side expiry protect a session', async () => {
  const api = client();
  const email = 'alex@example.edu';
  assert.equal((await api('/session')).user, null);
  await api('/register', 'POST', { name: 'Alex', email, password: 'short' }, 400);
  const { user, cookie, setCookie } = await api(
    '/register',
    'POST',
    { name: 'Alex', email, password },
    201,
  );
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name', 'saved']);
  const stored = await User.findById(user.id).select('+passwordHash');
  assert.ok(stored.passwordHash && !stored.passwordHash.includes(password));
  const raw = cookie.split('=')[1];
  const key = createHash('sha256').update(raw).digest('hex');
  assert.ok(await Session.exists({ _id: key }));
  assert.deepEqual((await api('/session')).user, user);
  await api('/register', 'POST', { name: 'Alex', email: email.toUpperCase(), password }, 409);
  await api('/logout', 'POST');
  assert.equal((await client(cookie)('/session')).user, null);
  await api('/login', 'POST', { email, password: 'incorrect' }, 401);
  assert.deepEqual((await api('/login', 'POST', { email, password })).user, user);
  await Session.updateOne({ user: user.id }, { expiresAt: new Date(0) });
  await api('/loans', 'GET', undefined, 401);
});

test('invalid listings, requests and foreign IDs fail safely', async () => {
  await client()('/items', 'POST', gear, 401);
  const { request } = await student();
  for (const invalid of [
    { image: 'https://example.com/avatar' },
    { image: 'data:image/jpeg;base64,/9j/2Q==' },
    { title: '  ' },
    { category: 'Unlisted' },
    { owner: 'forged' },
  ])
    await request('/items', 'POST', { ...gear, ...invalid }, 400);
  await request('/items', 'POST', '{', 400);
  await request('/items', 'POST', { ...gear, image: 'x'.repeat(450000) }, 413);
  await request('/items/invalid', 'DELETE', undefined, 400);
  await request('/items/0123456789abcdef01234567', 'DELETE', undefined, 404);
});

test('saved items are private, idempotent, and removed when the owner archives', async () => {
  const { owner, item, path } = await listing();
  const { request } = await student();
  const saved = '/saved/' + item.id;
  await request(saved, 'PUT', { saved: true });
  assert.deepEqual((await request(saved, 'PUT', { saved: true })).user.saved, [item.id]);
  assert.deepEqual((await owner('/session')).user.saved, []);
  assert.deepEqual((await request(saved, 'PUT', { saved: false })).user.saved, []);
  await request(saved, 'PUT', { saved: true });
  await request(path, 'DELETE', undefined, 403);
  await owner(path, 'DELETE');
  assert.deepEqual((await request('/session')).user.saved, []);
  await request(saved, 'PUT', { saved: true }, 404);
  assert.ok(!(await request('/items')).items.some((i) => i.id === item.id));
});

test('date limits, no self-booking, inclusive endpoints and adjacent availability', async () => {
  const { owner, book } = await listing();
  const { request } = await student();
  await owner(book, 'POST', reservation(0, 0), 403);
  for (const invalid of [
    reservation(-1, 0),
    reservation(2, 1),
    reservation(0, 14),
    reservation(90, 91),
    { ...reservation(0, 1), start: '2026-02-30' },
    { ...reservation(1, 1), status: 'returned' },
  ])
    await request(book, 'POST', invalid, 400);
  await request(book, 'POST', reservation(0, 13), 201);
  await request(book, 'POST', reservation(13, 14), 409);
  await request(book, 'POST', reservation(14, 14), 201);
  await request(book, 'POST', reservation(90, 90), 201);
});

test('a single concurrent request wins and unrelated students cannot see contacts', async () => {
  const { owner, book, item } = await listing();
  const a = await student();
  const b = await student();
  const reserve = (person, dates) =>
    fetch(base + book, {
      method: 'POST',
      headers: { cookie: person.cookie, 'content-type': 'application/json' },
      body: JSON.stringify(dates),
    });
  const responses = await Promise.all([
    reserve(await a.request('/session'), reservation(2, 5)),
    reserve(await b.request('/session'), reservation(4, 6)),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await Item.findById(item.id)).bookings.length, 1);
  const anonymous = (await client()('/items')).items.find((i) => i.id === item.id);
  assert.deepEqual(Object.keys(anonymous.busy[0]).sort(), ['end', 'start', 'status']);
  assert.deepEqual(Object.keys(anonymous.owner).sort(), ['id', 'name']);
  const loser = responses[0].status === 409 ? a : b;
  assert.deepEqual((await loser.request('/loans')).loans, []);
  const { loans } = await owner('/loans');
  assert.equal(loans.length, 1);
  const path = book + '/' + loans[0].id;
  await loser.request(path, 'PATCH', { status: 'cancelled' }, 403);
  await owner(path, 'PATCH', collect, 409);
  await owner(path, 'PATCH', { status: 'cancelled' });
  await loser.request(book, 'POST', reservation(2, 5), 201);
  assert.equal((await loser.request('/loans')).loans.length, 1);
});

test('borrower cancellation, handover permissions, early return and retained history', async () => {
  const { owner, user, book, item, path } = await listing();
  const { request, user: borrower } = await student();
  await request(book, 'POST', reservation(0, 0), 201);
  const original = (await request('/loans')).loans[0];
  assert.equal(original.owner.email, user.email);
  assert.equal(original.borrower.email, borrower.email);
  await request(book + '/' + original.id, 'PATCH', { status: 'cancelled' });
  await request(book, 'POST', reservation(0, 1), 201);
  await owner(path, 'DELETE', undefined, 409);
  const active = (await owner('/loans')).loans.find((l) => l.status === 'reserved');
  const update = book + '/' + active.id;
  await request(update, 'PATCH', collect, 403);
  await owner(update, 'PATCH', giveBack, 409);
  await owner(update, 'PATCH', collect);
  await request(update, 'PATCH', { status: 'cancelled' }, 409);
  await owner(path, 'DELETE', undefined, 409);
  await owner(update, 'PATCH', giveBack);
  assert.deepEqual((await request('/items')).items.find((i) => i.id === item.id).busy, []);
  await owner(path, 'DELETE');
  assert.deepEqual((await request('/loans')).loans.map((l) => l.status).sort(), [
    'cancelled',
    'returned',
  ]);
});

test('past reservations expire, but an overdue item stays unavailable until returned', async () => {
  const { owner, item, book } = await listing();
  const { request, user } = await student();
  await Item.findByIdAndUpdate(item.id, {
    $push: {
      bookings: {
        $each: [
          { borrower: user.id, ...range(-6, -4), status: 'reserved' },
          { borrower: user.id, ...range(-3, -1), status: 'collected' },
        ],
      },
    },
  });
  const { loans } = await request('/loans');
  assert.equal(loans.filter((l) => l.status === 'cancelled').length, 1);
  await request(book, 'POST', reservation(0, 0), 409);
  await owner(book + '/' + loans.find((l) => l.status === 'collected').id, 'PATCH', {
    status: 'returned',
  });
  await request(book, 'POST', reservation(0, 0), 201);
});

test('turning off demos blocks existing sessions, demo logins and orphan bookings', async (t) => {
  const previous = process.env.DEMO;
  t.after(() => {
    if (previous === undefined) delete process.env.DEMO;
    else process.env.DEMO = previous;
  });
  process.env.DEMO = 'true';
  // Reproduce a database seeded before the switch was introduced.
  const account = { email: 'maya@example.test', password: 'CampusKit42' };
  await User.create({
    name: 'Maya Rao',
    email: account.email,
    passwordHash: await hashPassword(account.password),
  });
  const demo = client();
  await demo('/login', 'POST', account);
  const { item } = await demo('/items', 'POST', gear, 201);
  const member = await student();
  assert.ok((await member.request('/items')).items.some((i) => i.id === item.id));

  process.env.DEMO = 'false';
  const session = await demo('/session');
  assert.equal(session.demo, false);
  assert.equal(session.user, null);
  await demo('/loans', 'GET', undefined, 401);
  await demo('/login', 'POST', account, 403);
  await demo('/register', 'POST', { name: 'Kabir', email: 'KABIR@example.test', password }, 409);
  assert.deepEqual((await member.request('/session')).user, member.user);
  assert.ok(!(await member.request('/items')).items.some((i) => i.id === item.id));
  await member.request('/items/' + item.id + '/bookings', 'POST', reservation(0, 1), 404);
  await member.request('/saved/' + item.id, 'PUT', { saved: true }, 404);
});

test('an overdue loan blocks a later handover until the previous return is recorded', async () => {
  const { owner, item, book } = await listing();
  const first = await student();
  const next = await student();
  await next.request(book, 'POST', reservation(0, 1), 201);
  // Simulate yesterday's loan still being checked out when the next borrower arrives.
  await Item.findByIdAndUpdate(item.id, {
    $push: { bookings: { borrower: first.user.id, ...range(-2, -1), status: 'collected' } },
  });
  const { loans } = await owner('/loans');
  const previous = book + '/' + loans.find((loan) => loan.status === 'collected').id;
  const later = book + '/' + loans.find((loan) => loan.status === 'reserved').id;
  const blocked = await owner(later, 'PATCH', collect, 409);
  assert.match(blocked.error, /previous loan.*returned/i);
  assert.equal((await next.request('/loans')).loans[0].status, 'reserved');
  await owner(previous, 'PATCH', { status: 'returned' });
  await owner(later, 'PATCH', collect);
  assert.equal((await next.request('/loans')).loans[0].status, 'collected');
});

test('a pre-pledge booking keeps the original handover flow', async () => {
  const { owner, item, book } = await listing();
  const { request, user } = await student();
  // Reproduce a loan stored before the pledge fields existed, bypassing Mongoose defaults.
  const id = new mongoose.Types.ObjectId(item.id);
  const legacy = {
    _id: new mongoose.Types.ObjectId(),
    borrower: new mongoose.Types.ObjectId(user.id),
    ...range(0, 0),
    status: 'reserved',
  };
  await Item.collection.updateOne({ _id: id }, { $push: { bookings: legacy } });
  const [loan] = (await request('/loans')).loans;
  assert.equal(loan.idPledgeAccepted, false);
  assert.equal(loan.pledgeReturned, false);
  const url = book + '/' + loan.id;
  await owner(url, 'PATCH', collect, 400);
  await owner(url, 'PATCH', { status: 'collected' });
  await owner(url, 'PATCH', { status: 'returned' });
  await request(url, 'PATCH', { pledgeReturned: true }, 409);
  await request(book, 'POST', range(0, 0), 400);
  await request(book, 'POST', reservation(0, 0), 201);
});

test('new bookings require explicit agreement and reject card details', async () => {
  const { owner, item, book } = await listing();
  const { request } = await student();
  const dates = range(0, 1);
  assert.equal('idPledgeAccepted' in item, false);
  await owner('/items', 'POST', { ...gear, idPledgeAccepted: false }, 400);
  for (const invalid of [
    dates,
    { ...dates, idPledgeAccepted: false },
    { ...dates, idPledgeAccepted: 'true' },
    { ...dates, idPledgeAccepted: true, idNumber: 'invalid' },
    { ...dates, idPledgeAccepted: true, pledgeReturned: true },
  ])
    await request(book, 'POST', invalid, 400);
  assert.equal((await Item.findById(item.id)).bookings.length, 0);
  await request(book, 'POST', reservation(0, 1), 201);
  const [loan] = (await request('/loans')).loans;
  assert.equal(loan.idPledgeAccepted, true);
  const url = book + '/' + loan.id;
  await owner(url, 'PATCH', { ...collect, idPhoto: 'invalid' }, 400);
  await owner(url, 'PATCH', { ...collect, handoverConfirmed: false }, 400);
  await request(url, 'PATCH', collect, 403);
  await request(url, 'PATCH', { status: 'cancelled' });
  await request(url, 'PATCH', { pledgeReturned: true }, 409);
});

test('the ID card pledge requires two handovers and an independent borrower acknowledgment', async () => {
  const { owner, item, path, book } = await listing();
  const { request } = await student();
  const other = await student();
  const dates = reservation(0, 1);
  await request(book, 'POST', dates, 201);
  const [loan] = (await request('/loans')).loans;
  const url = book + '/' + loan.id;
  const ack = { pledgeReturned: true };
  const publicItem = (await client()('/items')).items.find((i) => i.id === item.id);
  assert.equal('idPledgeAccepted' in publicItem, false);
  assert.deepEqual(publicItem.busy, [{ ...range(0, 1), status: 'reserved' }]);
  await other.request(book, 'POST', dates, 409);
  await owner(url, 'PATCH', { status: 'collected' }, 400);
  await owner(url, 'PATCH', collect);
  await request(url, 'PATCH', ack, 409);
  await owner(url, 'PATCH', { status: 'returned' }, 400);
  await owner(url, 'PATCH', { ...giveBack, ...ack }, 400);
  await owner(url, 'PATCH', giveBack);
  assert.equal((await request('/loans')).loans[0].pledgeReturned, false);
  await owner(url, 'PATCH', ack, 403);
  await other.request(url, 'PATCH', ack, 403);
  await other.request(book, 'POST', dates, 201);
  const second = book + '/' + (await other.request('/loans')).loans[0].id;
  await other.request(second, 'PATCH', { status: 'cancelled' });
  await other.request(second, 'PATCH', ack, 409);
  await owner(path, 'DELETE');
  await request(url, 'PATCH', { pledgeReturned: false }, 400);
  const { cookie } = await request('/session');
  const acknowledge = () =>
    fetch(base + url, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(ack),
    });
  const attempts = await Promise.all([acknowledge(), acknowledge()]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await request('/loans')).loans[0].pledgeReturned, true);
  const history = (await owner('/loans')).loans;
  assert.equal(history.find((l) => l.id === loan.id).pledgeReturned, true);
  assert.equal(history.find((l) => l.status === 'cancelled').pledgeReturned, false);
});
