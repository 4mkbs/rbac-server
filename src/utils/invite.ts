import { v4 as uuidv4 } from 'uuid';

export const generateInviteToken = (): string => {
  return uuidv4();
};

export const getInviteExpiryDate = (hours: number): Date => {
  const date = new Date();
  date.setHours(date.getHours() + hours);
  return date;
};
