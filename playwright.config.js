import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const baseURL = 'http://127.0.0.1:4187';

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL,
    channel: process.env.PW_CHROME ? 'chrome' : undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node server/index.js',
    url: baseURL + '/api/health',
    timeout: 180_000,
    // Override .env so tests never use a developer's personal database.
    env: {
      HOST: '127.0.0.1',
      PORT: '4187',
      MONGODB_URI: '',
      LOCAL_DB_PATH: join(tmpdir(), 'campuskit-e2e-' + randomUUID()),
      DEMO: 'true',
      SECURE_COOKIE: 'false',
    },
  },
});
