import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';

const { Admin } = require('../models/Admin');
const { seedLibraryAdmin } = require('../scripts/seed-library-admin');

beforeAll(connectTestDB);
afterEach(clearDB);
afterAll(disconnectTestDB);

describe('seedLibraryAdmin', () => {
  it('creates one active LIBRARY_ADMIN with a hashed password, and is safe to run twice', async () => {
    const opts = { email: 'library@nitt.edu', password: 'a long password', username: 'Library' };
    await seedLibraryAdmin(opts);
    await seedLibraryAdmin(opts);

    const admins = await Admin.find({ role: 'LIBRARY_ADMIN' });
    expect(admins).toHaveLength(1);
    expect(admins[0].status).toBe('active');
    expect(admins[0].departmentId).toBeUndefined();
    expect(admins[0].password).not.toBe(opts.password);
  });

  it('refuses to run without an email and password', async () => {
    await expect(seedLibraryAdmin({ email: '', password: '' })).rejects.toThrow();
  });
});
