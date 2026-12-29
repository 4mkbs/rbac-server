import mongoose, { Document, Schema } from 'mongoose';
import { tenantGuard } from './tenantGuard';

/** Someone who has access to apps. Most people here never sign in (see User). */
export interface IPerson extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  name: string;
  email: string | null;
  jobTitle: string;
  /** Last working day as YYYY-MM-DD, because a day has no time zone. */
  lastDay: string | null;
}

const personSchema = new Schema<IPerson>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, default: null, lowercase: true, trim: true },
    jobTitle: { type: String, default: '', trim: true, maxlength: 100 },
    lastDay: { type: String, default: null },
  },
  { timestamps: true }
);

personSchema.index(
  { organizationId: 1, email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } }
);
personSchema.plugin(tenantGuard);

export const Person = mongoose.model<IPerson>('Person', personSchema);
