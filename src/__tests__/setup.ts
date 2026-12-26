import mongoose from 'mongoose';

beforeAll(async () => {
  const mongoUri = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017';
  await mongoose.connect(mongoUri, {
    // One database per Jest worker, because each file drops its database
    dbName: `rbac_test_${process.env.JEST_WORKER_ID}`,
  });
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

// Placeholder test to prevent Jest from failing
describe('Test Setup', () => {
  it('should connect to the database', () => {
    expect(mongoose.connection.readyState).toBe(1);
  });
});
