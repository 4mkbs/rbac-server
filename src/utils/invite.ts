import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export const generateInviteToken = (): string => {
  return uuidv4();
};

/** Only this hash is stored, so a leaked database contains no usable links. */
export const hashInviteToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const getInviteExpiryDate = (hours: number): Date => {
  const date = new Date();
  date.setHours(date.getHours() + hours);
  return date;
};
