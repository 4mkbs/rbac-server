import mongoose, { Document, Schema } from 'mongoose';
import { UserRole } from '../types/enums';

export interface IInvite extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  email: string;
  role: UserRole;
  token: string;
  expiresAt: Date;
  acceptedAt?: Date | null;
  cancelledAt?: Date | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  isExpired(): boolean;
  isAccepted(): boolean;
}

const inviteSchema = new Schema<IInvite>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.MEMBER,
    },
    // SHA-256 of the token in the link. The field keeps its old name because
    // existing databases have a unique index on it.
    token: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Check if invite is expired
inviteSchema.methods.isExpired = function (): boolean {
  return new Date() > this.expiresAt;
};

// Check if invite is already accepted
inviteSchema.methods.isAccepted = function (): boolean {
  return this.acceptedAt !== null;
};

// Index for faster lookups (token index already created by unique: true)
inviteSchema.index({ organizationId: 1, createdAt: -1 });
inviteSchema.index({ email: 1 });
inviteSchema.index({ expiresAt: 1 });

export const Invite = mongoose.model<IInvite>('Invite', inviteSchema);
