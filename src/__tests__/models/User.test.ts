import { Types } from 'mongoose';
import { User } from '../../models';
import { UserRole, UserStatus } from '../../types/enums';

describe('User Model', () => {
  it('should create a user with valid data', async () => {
    const userData = {
      organizationId: new Types.ObjectId(),
      name: 'Test User',
      email: 'test@example.com',
      password: 'Password123',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    };

    const user = new User(userData);
    const savedUser = await user.save();

    expect(savedUser._id).toBeDefined();
    expect(savedUser.name).toBe(userData.name);
    expect(savedUser.email).toBe(userData.email);
    expect(savedUser.role).toBe(userData.role);
    expect(savedUser.status).toBe(userData.status);
  });

  it('should hash password before saving', async () => {
    const userData = {
      organizationId: new Types.ObjectId(),
      name: 'Test User',
      email: 'test2@example.com',
      password: 'Password123',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    };

    const user = new User(userData);
    await user.save();

    const savedUser = await User.findById(user._id).select('+password');
    expect(savedUser?.password).not.toBe(userData.password);
  });

  it('should compare password correctly', async () => {
    const password = 'Password123';
    const userData = {
      organizationId: new Types.ObjectId(),
      name: 'Test User',
      email: 'test3@example.com',
      password,
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    };

    const user = new User(userData);
    await user.save();

    const savedUser = await User.findById(user._id).select('+password');
    const isMatch = await savedUser?.comparePassword(password);
    expect(isMatch).toBe(true);

    const isWrongMatch = await savedUser?.comparePassword('wrongpassword');
    expect(isWrongMatch).toBe(false);
  });

  it('should not allow duplicate emails', async () => {
    const userData = {
      organizationId: new Types.ObjectId(),
      name: 'Test User',
      email: 'duplicate@example.com',
      password: 'Password123',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    };

    const user1 = new User(userData);
    await user1.save();

    const user2 = new User(userData);
    await expect(user2.save()).rejects.toThrow();
  });
});
