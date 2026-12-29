import mongoose, { Document, Schema } from 'mongoose';

export interface IOrganization extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
}

const organizationSchema = new Schema<IOrganization>(
  { name: { type: String, required: true, trim: true, maxlength: 100 } },
  { timestamps: true }
);

export const Organization = mongoose.model<IOrganization>('Organization', organizationSchema);
