import { MongoMemoryReplSet } from 'mongodb-memory-server';

declare global {
  var __MONGOD__: MongoMemoryReplSet | undefined;
}

export default async function globalSetup() {
  // A one-node replica set, not a standalone server: adding a Candidate writes in a transaction,
  // and MongoDB only runs transactions on a replica set member.
  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  globalThis.__MONGOD__ = mongod;
  // Workers are spawned after this runs, so they inherit it
  process.env.MONGO_BASE_URI = mongod.getUri();
}
