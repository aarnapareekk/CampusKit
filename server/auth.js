import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Session, User } from './models.js';

const derive = promisify(scrypt);
const cookieName = 'campuskit';
const lifetime = 7 * 24 * 60 * 60 * 1000;
// The same database may have been seeded before demo mode was switched off.
export const demoEmails = ['maya@example.test', 'kabir@example.test'];
export const demoEnabled = () => process.env.DEMO !== 'false';
export async function disabledOwners() {
  return demoEnabled() ? [] : User.distinct('_id', { email: { $in: demoEmails } });
}
const credentials = z.strictObject({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email('Enter a valid email address.')),
  password: z.string().min(8, 'Use at least 8 characters for your password.').max(128),
});
const registration = credentials.extend({ name: z.string().trim().min(2).max(60) });

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64);
  return salt + ':' + key.toString('hex');
}

async function matches(password, stored) {
  // Spend the same scrypt work even when the requested email is unknown.
  const [salt, hex] = stored?.split(':') ?? ['', '00'.repeat(64)];
  const key = await derive(password, salt, 64);
  return timingSafeEqual(key, Buffer.from(hex, 'hex'));
}

const digest = (token) => createHash('sha256').update(token).digest('hex');
const getToken = (req) =>
  req.headers.cookie?.match(/(?:^|;\s*)campuskit=([a-f0-9]{64})(?:;|$)/)?.[1];
const cookieOptions = (req) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: req.secure || process.env.SECURE_COOKIE === 'true',
});
export const profile = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  saved: user.saved,
});

async function signOut(req) {
  const token = getToken(req);
  if (token) await Session.deleteOne({ _id: digest(token) });
}

async function signIn(req, res, user) {
  await signOut(req);
  const token = randomBytes(32).toString('hex');
  await Session.create({
    _id: digest(token),
    user: user._id,
    expiresAt: new Date(Date.now() + lifetime),
  });
  res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: lifetime });
  res.json({ user: profile(user) });
}

async function currentUser(req) {
  const token = getToken(req);
  if (!token) return null;
  // MongoDB's TTL sweep may run late. Check expiry on every request too.
  const session = await Session.findOne({
    _id: digest(token),
    expiresAt: { $gt: new Date() },
  }).populate('user');
  if (!demoEnabled() && demoEmails.includes(session?.user?.email)) {
    await session.deleteOne();
    return null;
  }
  return session?.user ?? null;
}

export async function requireUser(req, res, next) {
  req.user = await currentUser(req);
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}

export function authRoutes() {
  const router = Router();
  const attempts = rateLimit({
    windowMs: 60_000,
    limit: 15,
    skipSuccessfulRequests: true,
    message: { error: 'Too many attempts. Try again in a minute.' },
  });
  router.get('/session', async (req, res) => {
    const user = await currentUser(req);
    res.json({ user: user ? profile(user) : null, demo: demoEnabled() });
  });
  router.post('/register', attempts, async (req, res) => {
    const { name, email, password } = registration.parse(req.body);
    if (demoEmails.includes(email)) {
      return res
        .status(409)
        .json({ error: 'This address is reserved for demos. Use another email.' });
    }
    const user = await User.create({ name, email, passwordHash: await hashPassword(password) });
    await signIn(req, res.status(201), user);
  });
  router.post('/login', attempts, async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    if (!demoEnabled() && demoEmails.includes(email)) {
      return res.status(403).json({ error: 'Demo access is off. Sign in with your own account.' });
    }
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!(await matches(password, user?.passwordHash)) || !user) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }
    await signIn(req, res, user);
  });
  router.post('/logout', async (req, res) => {
    await signOut(req);
    res.clearCookie(cookieName, cookieOptions(req)).json({ user: null });
  });
  return router;
}
