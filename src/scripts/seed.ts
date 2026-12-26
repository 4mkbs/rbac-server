import mongoose from 'mongoose';
import { config } from '../config';
import { User, Project } from '../models';
import { UserRole, UserStatus, ProjectStatus } from '../types/enums';

const seedDatabase = async (): Promise<void> => {
  // Seeding deletes every user and project first
  if (config.nodeEnv === 'production') {
    console.error('Refusing to seed: NODE_ENV is production');
    process.exit(1);
  }

  try {
    // Connect to MongoDB
    await mongoose.connect(config.mongodb.uri);
    console.log('Connected to MongoDB');

    // Clear existing data
    await User.deleteMany({});
    await Project.deleteMany({});
    console.log('Cleared existing data');

    // Create admin user (password will be hashed by pre-save hook)
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'Admin@123',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });
    console.log('Created admin user:', admin.email);

    // Create manager user
    const manager = await User.create({
      name: 'Manager User',
      email: 'manager@example.com',
      password: 'Manager@123',
      role: UserRole.MANAGER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });
    console.log('Created manager user:', manager.email);

    // Create staff user
    const staff = await User.create({
      name: 'Staff User',
      email: 'staff@example.com',
      password: 'Staff@123',
      role: UserRole.STAFF,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });
    console.log('Created staff user:', staff.email);

    // Create inactive user
    const inactive = await User.create({
      name: 'Inactive User',
      email: 'inactive@example.com',
      password: 'Inactive@123',
      role: UserRole.STAFF,
      status: UserStatus.INACTIVE,
      invitedAt: new Date(),
    });
    console.log('Created inactive user:', inactive.email);

    // Create sample projects
    const projects = [
      {
        name: 'E-commerce Platform',
        description: 'Building a modern e-commerce platform with React and Node.js',
        status: ProjectStatus.ACTIVE,
        createdBy: admin._id,
      },
      {
        name: 'Mobile App Development',
        description: 'Cross-platform mobile application using React Native',
        status: ProjectStatus.ACTIVE,
        createdBy: manager._id,
      },
      {
        name: 'Data Analytics Dashboard',
        description: 'Real-time analytics dashboard with data visualization',
        status: ProjectStatus.ACTIVE,
        createdBy: staff._id,
      },
      {
        name: 'Legacy System Migration',
        description: 'Migrating legacy systems to cloud infrastructure',
        status: ProjectStatus.ARCHIVED,
        createdBy: admin._id,
      },
      {
        name: 'API Gateway Implementation',
        description: 'Implementing centralized API gateway for microservices',
        status: ProjectStatus.ACTIVE,
        createdBy: manager._id,
      },
    ];

    await Project.insertMany(projects);
    console.log('Created sample projects');

    console.log('\n✅ Database seeded successfully!');
    console.log('\n📝 Test Credentials:');
    console.log('-------------------');
    console.log('Admin:   admin@example.com / Admin@123');
    console.log('Manager: manager@example.com / Manager@123');
    console.log('Staff:   staff@example.com / Staff@123');
    console.log('Inactive: inactive@example.com / Inactive@123 (cannot login)');

    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  }
};

seedDatabase();
