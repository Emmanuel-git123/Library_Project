// Runs once, before any test file. Starts a throwaway MongoDB and hands its
// address to the test files; stops it when the run ends.
// mongodb-memory-server downloads a mongod binary on first use, or uses the
// one at MONGOMS_SYSTEM_BINARY when that is set (see scripts/test-mongo.sh).
import { MongoMemoryServer } from 'mongodb-memory-server-core';

export default async function setup({ provide }) {
  const mongod = await MongoMemoryServer.create();
  provide('mongoUri', mongod.getUri('ethesis-test'));
  return async () => {
    await mongod.stop();
  };
}
