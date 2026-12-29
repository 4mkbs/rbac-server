import mongoose, { Document, Schema } from 'mongoose';
import { AccessLevel } from '../types/enums';
import { tenantGuard } from './tenantGuard';

/** Open access of one person to one app. Removed access is in the audit log. */
export interface IGrant extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  personId: mongoose.Types.ObjectId;
  appId: mongoose.Types.ObjectId;
  level: AccessLevel;
  /** Last day of temporary access as YYYY-MM-DD. */
  endsOn: string | null;
}

const grantSchema = new Schema<IGrant>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    personId: { type: Schema.Types.ObjectId, ref: 'Person', required: true },
    appId: { type: Schema.Types.ObjectId, ref: 'ManagedApp', required: true },
    level: { type: String, enum: Object.values(AccessLevel), required: true },
    endsOn: { type: String, default: null },
  },
  { timestamps: true }
);

grantSchema.index({ organizationId: 1, personId: 1, appId: 1 }, { unique: true });
grantSchema.plugin(tenantGuard);

export const Grant = mongoose.model<IGrant>('Grant', grantSchema);
