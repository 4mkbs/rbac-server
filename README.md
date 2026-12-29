# Keyroster API

Keyroster shows a small team who can reach which app, and keeps an account on a
list until someone confirms that it is closed. This is the API. The website is in
the `rbac-client` repository.

**Status:** first version. Access is recorded by hand or from a CSV file. Keyroster
does not change anything in GitHub, AWS or other apps yet.

## What it does

- **Organizations.** Anyone can create one. Its data is separate from every other.
- **Access map.** People, apps, and a level (read, write or admin) for each pair,
  with an optional last day.
- **Accounts to close.** Access of people who left, and temporary access that ended,
  stays open until a named person confirms the removal.
- **History.** Every change is stored together with who made it and when.
- **CSV import.** Shows the changes first. One wrong row means that nothing is saved.
  It never removes access.

## Run it

You need Node.js 24, pnpm, and MongoDB **as a replica set**, because each change and
its history entry are saved in one transaction. MongoDB Atlas already is one. Locally:

```bash
mongod --replSet rs0 --dbpath <folder>
mongosh --eval 'rs.initiate()'      # once
```

```bash
pnpm install
cp .env.example .env                # then set the two JWT secrets
pnpm seed                           # optional sample company; prints its password
pnpm dev
```

Do not use the database of the older RBAC project. Its users have no organization.

## Roles

| Role | Can do |
|---|---|
| Owner | Everything, including sign-ins, invites and the history |
| Manager | See and change the access map, and import a CSV file |
| Member | See the access recorded for their own email address |

A **person** on the map is not a **user**. Most people never need to sign in.

## Endpoints

All paths start with `/api`. Everything except the first group needs an access token.

| Method and path | Who |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/register-via-invite`, `/auth/refresh-token` | Anyone |
| `GET /auth/validate-invite/:token` | Anyone with the link |
| `GET /auth/me`, `POST /auth/logout` | Signed in |
| `GET /auth/sessions`, `DELETE /auth/sessions[/:id]` | Signed in, own sessions |
| `GET /access` | Signed in (members get their own row) |
| `POST /access/people`, `PUT` or `DELETE /access/people/:id` | Manager |
| `POST /access/apps`, `PUT` or `DELETE /access/apps/:id` | Manager |
| `PUT /access/grants`, `DELETE /access/grants/:id` | Manager |
| `POST /access/import` with `{ csv, apply }` | Manager |
| `POST /auth/invite`, `POST /auth/invites/:id/renew`, `DELETE /auth/invites/:id` | Owner |
| `GET /users`, `/users/:id`, `/users/invites`, `PATCH /users/:id/role`, `/users/:id/status` | Owner |
| `GET /audit-logs` with `action`, `user`, `from`, `to` | Owner |

CSV columns: `Person`, `App` and `Level` are required. `Email`, `Job title` and
`Ends on` (YYYY-MM-DD) are optional. Limits: 1,000 rows, 500 people and 50 apps.

## How it stays safe

- **Separate organizations.** People, apps, access and history refuse to run any
  query that does not name exactly one organization (`models/tenantGuard.ts`). Tests
  call the endpoints that take an id with ids of another organization.
- **History cannot be skipped.** A change and its history entry are saved together
  or not at all.
- **Sessions.** The refresh token is an httpOnly cookie that works once. Using an old
  one ends the session. Role and status are read from the database on each request.
- Cookie routes need a trusted `Origin`. Passwords are hashed with bcrypt. Invite
  links are stored only as a hash.

## Tests

```bash
MONGODB_TEST_URI='mongodb://localhost:27017/?replicaSet=rs0' pnpm test
```

The tests create and delete their own database on that server.

## Known gaps

1. The email address of a new account is not checked, so do not open sign-up to the
   public yet.
2. Invite links are not emailed. The owner copies them.
3. Rate limits live in process memory. They are not shared between instances.
4. One account belongs to one organization.
5. History entries cannot be changed through the app, but someone with access to the
   database can change them.
