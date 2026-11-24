// Runs before each test file's modules load, so src/config/env picks these up
// (dotenv never overrides variables that are already set).
const baseUri = process.env.MONGO_BASE_URI;
if (!baseUri) {
  throw new Error('MONGO_BASE_URI is not set: tests must run through jest globalSetup');
}

// One database per worker keeps parallel test files apart. The database name goes in the path,
// ahead of the replica set's `?replicaSet=` query, so build it as a URL rather than appending.
const mongoUri = new URL(baseUri);
mongoUri.pathname = `/hey-doc-test-${process.env.JEST_WORKER_ID ?? '1'}`;
process.env.MONGO_URI = mongoUri.toString();
process.env.NODE_ENV = 'test';

// Fake AWS credentials so nothing can reach real S3 even if a call slips past the mocks.
process.env.AWS_ACCESS_KEY_ID = 'test';
process.env.AWS_SECRET_ACCESS_KEY = 'test';
process.env.AWS_REGION = 'us-east-1';
process.env.AWS_S3_BUCKET_NAME = 'hey-doc-test';

// Each Company's web and email asset addresses are known and name the Company, so the email tests
// can tell whose a link or image is.
process.env.FRONTEND_URL = 'https://app.yesdoc.test';
process.env.FIGO_FRONTEND_URL = 'https://app.figo.test';
process.env.EMAIL_ASSET_BASE_URL = 'https://assets.yesdoc.test/email';
process.env.FIGO_EMAIL_ASSET_BASE_URL = 'https://assets.figo.test/email';

// Each Company's API hostname. A request's Host header says which Company's site it is on; the test
// helpers set it (see visitorOn), and supertest's own 127.0.0.1 is no Company's.
process.env.API_HOSTNAME = 'api.yesdoc.test';
process.env.FIGO_API_HOSTNAME = 'api.figo.test';

// Each Company's sender is known and names the Company. Neither Company has a mailbox, so no test
// can sign in to the real mailbox in the developer's .env; a test that needs a mailbox sets one up.
process.env.EMAIL_FROM = '"Yesdoc Healthcare" <compliance@yesdoc.test>';
process.env.EMAIL_REPLY_TO = 'replies@yesdoc.test';
process.env.FIGO_EMAIL_FROM = '"Figo" <compliance@figo.test>';
process.env.FIGO_EMAIL_REPLY_TO = 'replies@figo.test';
for (const prefix of ['', 'FIGO_']) {
  for (const setting of ['HOST', 'USER', 'PASS', 'OAUTH_TENANT_ID', 'OAUTH_CLIENT_ID', 'OAUTH_CLIENT_SECRET']) {
    process.env[`${prefix}SMTP_${setting}`] = '';
  }
}
