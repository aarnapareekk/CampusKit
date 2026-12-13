import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { demoEnabled } from './auth.js';
import { User, Item, Session } from './models.js';
import { seed } from './seed.js';

let localDatabase;
let server;

async function connect() {
  let uri = process.env.MONGODB_URI;
  if (!uri) {
    // A standalone mongod with its own port and durable files for local loans.
    // Never fall back to this database when a configured connection fails.
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    const dbPath = path.resolve(process.env.LOCAL_DB_PATH || '.local-db');
    await mkdir(dbPath, { recursive: true });
    localDatabase = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: 'wiredTiger', ip: '127.0.0.1', launchTimeout: 120000 },
    });
    uri = localDatabase.getUri('campuskit');
    console.log('Local MongoDB is storing loans in .local-db');
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
}

async function shutdown() {
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  await localDatabase?.stop({ doCleanup: false });
}

try {
  await connect();
  await Promise.all([User.init(), Item.init(), Session.init()]);
  if (demoEnabled()) await seed();
  const host = process.env.HOST || '127.0.0.1';
  server = createApp().listen(Number(process.env.PORT || 4000), host);
  await once(server, 'listening');
  console.log(`CampusKit is running at http://${host}:${server.address().port}`);
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  // Connection messages can include the database URI. Keep credentials out of logs.
  console.error('Could not start CampusKit.', error.code || error.name);
  console.error(
    error.code === 'EADDRINUSE'
      ? 'Choose an unused PORT.'
      : 'Check MONGODB_URI, or check the local MongoDB download and .local-db directory.',
  );
  await shutdown();
  process.exitCode = 1;
}
