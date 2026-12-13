import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authRoutes } from './auth.js';
import { catalogRoutes } from './catalog.js';
import { loanRoutes } from './loans.js';

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': null } } }));
  app.get('/api/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });

  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: 180,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests. Please try again in a minute.' },
    }),
  );
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.get('sec-fetch-site') === 'cross-site' && !['GET', 'HEAD'].includes(req.method)) {
      return res.status(403).json({ error: 'Open CampusKit to make changes.' });
    }
    next();
  });
  api.use(express.json({ limit: '420kb' }));
  for (const key of ['id', 'itemId', 'bookingId']) {
    api.param(key, (req, res, next, id) => {
      if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid ID.' });
      next();
    });
  }
  api.use(authRoutes());
  catalogRoutes(api);
  loanRoutes(api);
  api.use((req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use('/api', api);

  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));

  // Express 5 forwards rejected route promises here. Never expose server details.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof z.ZodError) {
      const { path: fields, message } = err.issues[0];
      const field = fields[0];
      const prefix = field ? field[0].toUpperCase() + field.slice(1) + ': ' : '';
      return res.status(400).json({ error: prefix + message });
    }
    if (err.code === 11000)
      return res.status(409).json({ error: 'This email is already registered.' });
    if (err.status === 413) return res.status(413).json({ error: 'Upload a smaller image.' });
    if (err.status >= 400 && err.status < 500)
      return res.status(err.status).json({ error: 'Invalid request.' });
    console.error('Request failed', err.name, err.code);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
