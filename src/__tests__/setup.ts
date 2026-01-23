import mongoose from 'mongoose';

beforeAll(async () => {
  // Use in-memory MongoDB for tests
  const mongoUri = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/rbac_test';
  await mongoose.connect(mongoUri);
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
