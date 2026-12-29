import mongoose, { ClientSession } from 'mongoose';

/** Save everything in `work` or nothing. It may run again after a conflict. */
export const inTransaction = <T>(work: (session: ClientSession) => Promise<T>): Promise<T> =>
  mongoose.connection.transaction(work) as Promise<T>;
