import { parse } from 'csv-parse/sync';
import { ClientSession, Types } from 'mongoose';
import validator from 'validator';
import { AuditLog, Grant, IGrant, IManagedApp, IPerson, ManagedApp, Person } from '../models';
import { AccessLevel, AuditAction } from '../types/enums';
import { AppError, inTransaction } from '../utils';

const MAX_PEOPLE = 500;
const MAX_APPS = 50;
const MAX_IMPORT_ROWS = 1000;

/** Who is acting. Everything here stays inside this person's organization. */
export interface Actor {
  organizationId: string;
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface PersonInput {
  name: string;
  email?: string | null;
  jobTitle?: string | null;
  lastDay?: string | null;
}

export interface GrantInput {
  personId: string;
  appId: string;
  level: AccessLevel;
  endsOn?: string | null;
}

export interface ImportResult {
  applied: boolean;
  newPeople: string[];
  newApps: string[];
  given: number;
  changed: number;
  unchanged: number;
  errors: { row: number; message: string }[];
}

interface Event {
  action: AuditAction;
  targetId: Types.ObjectId;
  targetType: 'Person' | 'ManagedApp' | 'Grant';
  /** Names are copied, so an entry stays readable after a person is deleted. */
  details: Record<string, unknown>;
}

const record = (actor: Actor, events: Event[], session: ClientSession) =>
  AuditLog.insertMany(
    events.map((event) => ({ ...event, ...actor })),
    { session }
  );

const accessDetails = (person: string, app: string, grant: Pick<IGrant, 'level' | 'endsOn'>) => ({
  person,
  app,
  level: grant.level,
  endsOn: grant.endsOn,
});

const personFields = (input: PersonInput) => ({
  name: input.name,
  email: input.email || null,
  jobTitle: input.jobTitle ?? '',
  lastDay: input.lastDay ?? null,
});

const assertRoom = (count: number, max: number, what: string): void => {
  if (count > max) throw AppError.conflict(`An organization can have at most ${max} ${what}`);
};

/**
 * Writing to the person and the app makes this transaction conflict with one
 * that deletes them at the same time, so no access can be left without either.
 */
const lockForGrant = async (
  organizationId: string,
  personId: string,
  appId: string,
  session: ClientSession
): Promise<[IPerson, IManagedApp]> => {
  const touch = { $set: { updatedAt: new Date() } };
  const person = await Person.findOneAndUpdate({ _id: personId, organizationId }, touch, { session });
  const app = await ManagedApp.findOneAndUpdate({ _id: appId, organizationId }, touch, { session });
  if (!person) throw AppError.notFound('Person not found');
  if (!app) throw AppError.notFound('App not found');
  return [person, app];
};

export class AccessService {
  /** The access map. With `email`, only that person's own row. */
  static async map(organizationId: string, email?: string) {
    const people = await Person.find({ organizationId, ...(email && { email }) }).sort({ name: 1, _id: 1 });
    const [apps, grants] = await Promise.all([
      ManagedApp.find({ organizationId }).sort({ name: 1 }).collation({ locale: 'en', strength: 2 }),
      Grant.find({ organizationId, ...(email && { personId: { $in: people.map((p) => p._id) } }) }),
    ]);
    return {
      people: people.map((p) => ({
        id: p._id,
        name: p.name,
        email: p.email,
        jobTitle: p.jobTitle,
        lastDay: p.lastDay,
      })),
      apps: apps.map((a) => ({ id: a._id, name: a.name })),
      grants: grants.map((g) => ({
        id: g._id,
        personId: g.personId,
        appId: g.appId,
        level: g.level,
        endsOn: g.endsOn,
      })),
    };
  }

  static addPerson(actor: Actor, input: PersonInput) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      assertRoom((await Person.countDocuments({ organizationId }).session(session)) + 1, MAX_PEOPLE, 'people');
      const person = new Person({ organizationId, ...personFields(input) });
      await person.save({ session });
      await record(
        actor,
        [{ action: AuditAction.PERSON_ADDED, targetId: person._id, targetType: 'Person', details: { person: person.name } }],
        session
      );
      return { id: person._id };
    });
  }

  static updatePerson(actor: Actor, id: string, input: PersonInput) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const next = personFields(input);
      const old = await Person.findOneAndUpdate({ _id: id, organizationId }, next, { session });
      if (!old) throw AppError.notFound('Person not found');

      const changed = (['name', 'email', 'jobTitle', 'lastDay'] as const).filter((f) => old[f] !== next[f]);
      if (changed.length === 0) return;
      await record(
        actor,
        [{
          action: AuditAction.PERSON_UPDATED,
          targetId: old._id,
          targetType: 'Person',
          details: {
            person: next.name,
            changes: Object.fromEntries(changed.map((f) => [f, { from: old[f], to: next[f] }])),
          },
        }],
        session
      );
    });
  }

  static deletePerson(actor: Actor, id: string) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const person = await Person.findOneAndDelete({ _id: id, organizationId }, { session });
      if (!person) throw AppError.notFound('Person not found');
      const open = await Grant.countDocuments({ organizationId, personId: id }).session(session);
      if (open > 0) throw AppError.conflict(`Remove this person's access first (${open} still open)`);
      await record(
        actor,
        [{ action: AuditAction.PERSON_DELETED, targetId: person._id, targetType: 'Person', details: { person: person.name } }],
        session
      );
    });
  }

  static addApp(actor: Actor, name: string) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      assertRoom((await ManagedApp.countDocuments({ organizationId }).session(session)) + 1, MAX_APPS, 'apps');
      const app = new ManagedApp({ organizationId, name });
      await app.save({ session });
      await record(
        actor,
        [{ action: AuditAction.APP_ADDED, targetId: app._id, targetType: 'ManagedApp', details: { app: name } }],
        session
      );
      return { id: app._id };
    });
  }

  static renameApp(actor: Actor, id: string, name: string) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const old = await ManagedApp.findOneAndUpdate({ _id: id, organizationId }, { name }, { session });
      if (!old) throw AppError.notFound('App not found');
      if (old.name === name) return;
      await record(
        actor,
        [{ action: AuditAction.APP_RENAMED, targetId: old._id, targetType: 'ManagedApp', details: { app: name, from: old.name } }],
        session
      );
    });
  }

  static deleteApp(actor: Actor, id: string) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const app = await ManagedApp.findOneAndDelete({ _id: id, organizationId }, { session });
      if (!app) throw AppError.notFound('App not found');
      const open = await Grant.countDocuments({ organizationId, appId: id }).session(session);
      if (open > 0) throw AppError.conflict(`Remove everyone's access to this app first (${open} still open)`);
      await record(
        actor,
        [{ action: AuditAction.APP_DELETED, targetId: app._id, targetType: 'ManagedApp', details: { app: app.name } }],
        session
      );
    });
  }

  /** Record access, or change the level or end date of access already recorded. */
  static setGrant(actor: Actor, { personId, appId, level, endsOn = null }: GrantInput) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const [person, app] = await lockForGrant(organizationId, personId, appId, session);
      const old = await Grant.findOneAndUpdate(
        { organizationId, personId, appId },
        { level, endsOn },
        { session, upsert: true }
      );
      if (old && old.level === level && old.endsOn === endsOn) return;

      const grant = old ?? (await Grant.findOne({ organizationId, personId, appId }).session(session))!;
      await record(
        actor,
        [{
          action: old ? AuditAction.ACCESS_CHANGED : AuditAction.ACCESS_GIVEN,
          targetId: grant._id,
          targetType: 'Grant',
          details: {
            ...accessDetails(person.name, app.name, { level, endsOn }),
            ...(old && { from: { level: old.level, endsOn: old.endsOn } }),
          },
        }],
        session
      );
    });
  }

  /** The acting person confirms that the access was removed in the app itself. */
  static removeGrant(actor: Actor, id: string) {
    const { organizationId } = actor;
    return inTransaction(async (session) => {
      const grant = await Grant.findOneAndDelete({ _id: id, organizationId }, { session });
      if (!grant) throw AppError.notFound('This access is already removed');
      const person = await Person.findOne({ _id: grant.personId, organizationId }).session(session);
      const app = await ManagedApp.findOne({ _id: grant.appId, organizationId }).session(session);
      await record(
        actor,
        [{
          action: AuditAction.ACCESS_REMOVED,
          targetId: grant._id,
          targetType: 'Grant',
          details: { ...accessDetails(person!.name, app!.name, grant), proof: 'BY_HAND' },
        }],
        session
      );
    });
  }

  /**
   * Add or change access from a CSV file. Nothing is ever removed, and nothing
   * is saved if any row has a problem. Without `apply` it only reports.
   */
  static importCsv(actor: Actor, csv: string, apply: boolean): Promise<ImportResult> {
    const { organizationId } = actor;
    const rows = readCsv(csv);

    return inTransaction(async (session) => {
      const [people, apps, grants] = [
        await Person.find({ organizationId }).session(session),
        await ManagedApp.find({ organizationId }).session(session),
        await Grant.find({ organizationId }).session(session),
      ];
      const appByName = new Map(apps.map((app) => [app.name.toLowerCase(), app]));
      const grantByPair = new Map(grants.map((g) => [`${g.personId}.${g.appId}`, g]));
      const seen = new Set<string>();
      const newPeople: IPerson[] = [];
      const newApps: IManagedApp[] = [];
      const newGrants: IGrant[] = [];
      const changedGrants: IGrant[] = [];
      const events: Event[] = [];
      const errors: ImportResult['errors'] = [];
      let unchanged = 0;

      rows.forEach((row, index) => {
        // Row 1 is the header
        const fail = (message: string) => errors.push({ row: index + 2, message });
        const name = row.person ?? '';
        const email = row.email?.toLowerCase() || null;
        const appName = row.app ?? '';
        const level = row.level?.toUpperCase() as AccessLevel;
        const endsOn = row['ends on'] || null;

        if (!name || name.length > 100) return fail('Person is missing or too long');
        if (email && !validator.isEmail(email)) return fail(`"${email}" is not an email address`);
        if (!appName || appName.length > 60) return fail('App is missing or too long');
        if (!Object.values(AccessLevel).includes(level)) return fail('Level must be Read, Write or Admin');
        if (endsOn && !validator.isDate(endsOn, { format: 'YYYY-MM-DD', strictMode: true })) {
          return fail('Ends on must be a date like 2026-12-31');
        }

        const sameName = people.filter((p) => p.name.toLowerCase() === name.toLowerCase());
        let person = email ? people.find((p) => p.email === email) : sameName[0];
        if (!email && sameName.length > 1) {
          return fail(`There are ${sameName.length} people named ${name}. Add their email`);
        }
        // Otherwise the same person would quietly appear twice
        if (email && !person && sameName.some((p) => !p.email)) {
          return fail(`${name} is already listed without an email. Add ${email} to them first`);
        }
        if (!person) {
          person = new Person({
            organizationId,
            ...personFields({ name, email, jobTitle: row['job title']?.slice(0, 100) }),
          });
          people.push(person);
          newPeople.push(person);
          events.push({ action: AuditAction.PERSON_ADDED, targetId: person._id, targetType: 'Person', details: { person: name } });
        }

        let app = appByName.get(appName.toLowerCase());
        if (!app) {
          app = new ManagedApp({ organizationId, name: appName });
          appByName.set(appName.toLowerCase(), app);
          newApps.push(app);
          events.push({ action: AuditAction.APP_ADDED, targetId: app._id, targetType: 'ManagedApp', details: { app: appName } });
        }

        const pair = `${person._id}.${app._id}`;
        if (seen.has(pair)) return fail(`${person.name} and ${app.name} are already in an earlier row`);
        seen.add(pair);

        const grant = grantByPair.get(pair);
        if (grant && grant.level === level && grant.endsOn === endsOn) {
          unchanged += 1;
          return;
        }
        const details = accessDetails(person.name, app.name, { level, endsOn });
        if (grant) {
          events.push({
            action: AuditAction.ACCESS_CHANGED,
            targetId: grant._id,
            targetType: 'Grant',
            details: { ...details, from: { level: grant.level, endsOn: grant.endsOn } },
          });
          grant.set({ level, endsOn });
          changedGrants.push(grant);
        } else {
          const added = new Grant({ organizationId, personId: person._id, appId: app._id, level, endsOn });
          newGrants.push(added);
          events.push({ action: AuditAction.ACCESS_GIVEN, targetId: added._id, targetType: 'Grant', details });
        }
      });

      assertRoom(people.length, MAX_PEOPLE, 'people');
      assertRoom(appByName.size, MAX_APPS, 'apps');

      const applied = apply && errors.length === 0;
      if (applied && events.length > 0) {
        await Person.insertMany(newPeople, { session });
        await ManagedApp.insertMany(newApps, { session });
        await Grant.insertMany(newGrants, { session });
        for (const { _id, level, endsOn } of changedGrants) {
          await Grant.updateOne({ _id, organizationId }, { level, endsOn }, { session });
        }
        // Conflicts with a deletion of any person or app that this file uses
        const touch = { $set: { updatedAt: new Date() } };
        await Person.updateMany({ organizationId, _id: { $in: [...seen].map((s) => s.split('.')[0]) } }, touch, { session });
        await ManagedApp.updateMany({ organizationId, _id: { $in: [...seen].map((s) => s.split('.')[1]) } }, touch, { session });
        await record(
          actor,
          events.map((event) => ({ ...event, details: { ...event.details, via: 'CSV' } })),
          session
        );
      }

      return {
        applied,
        newPeople: newPeople.map((p) => p.name),
        newApps: newApps.map((a) => a.name),
        given: newGrants.length,
        changed: changedGrants.length,
        unchanged,
        errors,
      };
    });
  }
}

type CsvRow = Partial<Record<'person' | 'email' | 'job title' | 'app' | 'level' | 'ends on', string>>;

const readCsv = (csv: string): CsvRow[] => {
  let headers: string[] = [];
  let rows: CsvRow[];
  try {
    rows = parse(csv, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      columns: (header: string[]) => (headers = header.map((h) => h.toLowerCase())),
    }) as CsvRow[];
  } catch (error) {
    throw AppError.badRequest(`The file is not valid CSV: ${(error as Error).message}`);
  }
  const missing = ['person', 'app', 'level'].filter((column) => !headers.includes(column));
  if (missing.length > 0) {
    throw AppError.badRequest(`The first row must name these columns: ${missing.join(', ')}`);
  }
  if (rows.length === 0) throw AppError.badRequest('The file has no rows');
  if (rows.length > MAX_IMPORT_ROWS) {
    throw AppError.badRequest(`The file has more than ${MAX_IMPORT_ROWS} rows`);
  }
  return rows;
};
