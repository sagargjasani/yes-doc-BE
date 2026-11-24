import mongoose from 'mongoose';
import { sessionStore } from '../../src/app';
import { closeTestServer } from '../helpers/server';

// No real email: sendEmail is a jest.fn() that reports each email as sent, as a working mailbox
// would; renderEmail stays real.
jest.mock('../../src/emails/send', () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));

// No real S3: every export is auto-mocked (including ones added later); pure helpers stay real.
jest.mock('../../src/services/s3.service', () => {
  const actual = jest.requireActual('../../src/services/s3.service');
  return {
    ...jest.createMockFromModule<typeof actual>('../../src/services/s3.service'),
    getCandidateS3Key: actual.getCandidateS3Key,
    generatePresignedPostUrl: jest.fn().mockResolvedValue({ url: 'https://s3.test/upload', fields: {} }),
    generatePresignedGetUrl: jest.fn().mockResolvedValue('https://s3.test/download'),
  };
});

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI!);
  // Let collection and index creation finish before any test or the final dropDatabase. On the
  // replica set a drop is slow enough that startup still running alongside it fails the suite
  // ("database is in the process of being dropped"). The session store starts on any call.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await new Promise((resolve) => sessionStore.length(resolve));
});

afterEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await closeTestServer();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await sessionStore.close();
});
