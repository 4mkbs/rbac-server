import mongoose from 'mongoose';
import '../models';

beforeAll(async () => {
  const mongoUri = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/?replicaSet=rs0';
  await mongoose.connect(mongoUri, {
    // One database per Jest worker, because each file drops its database
    dbName: `rbac_test_${process.env.JEST_WORKER_ID}`,
  });
  // Unique indexes must exist before a test relies on them
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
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
