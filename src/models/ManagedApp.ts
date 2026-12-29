import mongoose, { Document, Schema } from 'mongoose';
import { tenantGuard } from './tenantGuard';

/** A service people get access to, such as GitHub or AWS. */
export interface IManagedApp extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  name: string;
}

const managedAppSchema = new Schema<IManagedApp>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
  },
  { timestamps: true }
);

// "GitHub" and "github" are the same app
managedAppSchema.index(
  { organizationId: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
managedAppSchema.plugin(tenantGuard);

export const ManagedApp = mongoose.model<IManagedApp>('ManagedApp', managedAppSchema);
