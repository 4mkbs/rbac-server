import mongoose, { Document, Schema } from 'mongoose';

/**
 * One document per login ("token family"). Only the hash of the newest refresh
 * token id is stored, so rotating is a single atomic compare-and-set and any
 * older token of the same family is recognised as reuse.
 */
export interface IRefreshSession extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  currentTokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refreshSessionSchema = new Schema<IRefreshSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    currentTokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    ipAddress: { type: String },
    userAgent: { type: String, maxlength: 500 },
  },
  { timestamps: true }
);

// MongoDB removes the session once it has expired
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSession = mongoose.model<IRefreshSession>(
  'RefreshSession',
  refreshSessionSchema
);
