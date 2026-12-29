import { Query, Schema } from 'mongoose';

/**
 * Refuses any query that does not name one organization. Forgetting the filter
 * then fails at once instead of showing one company's data to another.
 */
export const tenantGuard = (schema: Schema): void => {
  schema.pre(
    [
      'find',
      'findOne',
      'findOneAndUpdate',
      'findOneAndReplace',
      'findOneAndDelete',
      'updateOne',
      'updateMany',
      'replaceOne',
      'deleteOne',
      'deleteMany',
      'countDocuments',
      'estimatedDocumentCount',
      'distinct',
    ],
    { query: true, document: false },
    function (this: Query<unknown, unknown>) {
      const { organizationId } = this.getFilter();
      // An operator such as { $ne: … } could match several organizations
      if (!organizationId || !/^[0-9a-f]{24}$/.test(String(organizationId))) {
        throw new Error(`${this.model.modelName} query without an organization`);
      }
    }
  );
  schema.pre('aggregate', () => {
    throw new Error('Aggregation is not covered by the organization check');
  });
};
