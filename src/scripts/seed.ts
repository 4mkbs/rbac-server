import mongoose from 'mongoose';
import { randomBytes } from 'crypto';
import { config } from '../config';
import { Organization, User } from '../models';
import { AccessService } from '../services';
import { UserRole } from '../types/enums';

const day = (offset: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString('en-CA');
};

// Sample people. `last` is days from today.
const PEOPLE = [
  { name: 'Nadia Rahman', email: 'owner@example.com', jobTitle: 'Engineering lead', apps: 'GitHub:Admin,Vercel:Admin,MongoDB:Admin,AWS:Admin,Figma:Read,Slack:Admin' },
  { name: 'Imran Hossain', email: 'manager@example.com', jobTitle: 'Backend engineer', apps: 'GitHub:Write,Vercel:Write,MongoDB:Read,AWS:Admin:2,Slack:Write' },
  { name: 'Sadia Karim', email: 'member@example.com', jobTitle: 'Frontend engineer', apps: 'GitHub:Write,Vercel:Admin,Figma:Write,Slack:Write' },
  { name: 'Arif Chowdhury', email: 'arif@example.com', jobTitle: 'Product designer', apps: 'GitHub:Read,Figma:Admin,Slack:Write' },
  { name: 'Tania Akter', email: 'tania@example.com', jobTitle: 'QA engineer', apps: 'GitHub:Read,Vercel:Read,MongoDB:Read:5,Slack:Write' },
  { name: 'Rafi Ahmed', email: 'rafi@example.com', jobTitle: 'Contractor', apps: 'GitHub:Admin,Vercel:Write:33,Slack:Write:-1' },
  { name: 'Lamia Noor', email: 'lamia@example.com', jobTitle: 'Backend engineer', last: 2, apps: 'GitHub:Write,MongoDB:Write,AWS:Read,Slack:Write' },
  { name: 'Mehedi Hasan', email: 'mehedi@example.com', jobTitle: 'Backend engineer', last: -45, apps: 'AWS:Admin,Figma:Write' },
];

const seed = async (): Promise<void> => {
  await mongoose.connect(config.mongodb.uri);
  try {
    if (await User.exists({ email: 'owner@example.com' })) {
      throw new Error('The sample company is already in this database');
    }
    const password = `Aa1${randomBytes(9).toString('base64url')}`;
    const organization = await Organization.create({ name: 'Rupkotha Studio' });
    const users = await User.create(
      [UserRole.OWNER, UserRole.MANAGER, UserRole.MEMBER].map((role, i) => ({
        organizationId: organization._id,
        name: PEOPLE[i].name,
        email: PEOPLE[i].email,
        password,
        role,
        invitedAt: new Date(),
      }))
    );

    const actor = { organizationId: organization._id.toString(), userId: users[0]._id.toString() };
    const rows = PEOPLE.flatMap((p) =>
      p.apps.split(',').map((access) => {
        const [app, level, ends] = access.split(':');
        return [p.name, p.email, p.jobTitle, app, level, ends ? day(Number(ends)) : ''].join(',');
      })
    );
    await AccessService.importCsv(actor, ['Person,Email,Job title,App,Level,Ends on', ...rows].join('\n'), true);

    const { people } = await AccessService.map(actor.organizationId);
    for (const { name, last, email, jobTitle } of PEOPLE) {
      if (last === undefined) continue;
      const { id } = people.find((p) => p.email === email)!;
      await AccessService.updatePerson(actor, id.toString(), { name, email, jobTitle, lastDay: day(last) });
    }

    console.log('Sample company added. Sign in as owner@, manager@ or member@example.com');
    console.log(`Password: ${password}`);
  } finally {
    await mongoose.disconnect();
  }
};

seed().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
