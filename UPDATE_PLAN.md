# RBAC system: update plan

Covers this repo (`rbac-server`) and `rbac-client`.

## Resume claims compared with the code

| Claim | Before | On `fix/resume-claims` |
|---|---|---|
| JWT/cookie auth | Both tokens in the response body and `localStorage` | Refresh token in an httpOnly cookie, access token in memory |
| Refresh token rotation | Old tokens stayed valid until expiry or logout | Each token works once; reuse ends that session |
| CORS/CSRF safeguards | Every origin allowed, no CSRF check | Allowlist enforced, trusted `Origin` required on cookie routes |
| Hierarchical authorization | Flat list of roles | `requireAtLeast(role)` using role rank |
| Audit logging, rate limiting, pagination | Present | Unchanged |

Also fixed: a public `/api/seed` endpoint with its key in the source, default JWT
secrets accepted in production, and role changes that did not affect tokens
already issued.

## Before deploying

1. Set `JWT_SECRET` and `JWT_REFRESH_SECRET` on the backend. It no longer starts
   in production without them.
2. In the frontend's Vercel project, set `VITE_API_URL=/api` or remove it. An
   absolute backend URL makes the cookie third-party, and refresh will fail.
3. Deploy backend and frontend together. Everyone has to sign in once.
4. Check that rate limits count each visitor separately. The API now sits behind
   the frontend's rewrite, so confirm `req.ip` is the visitor, not a proxy.

## Done after the first round

- Managers can edit projects. Deleting and restoring stay admin only. A test
  covers create, edit, delete and restore for every role.
- The admin's "Include deleted" filter works. It was silently ignored before.
- Search text is matched literally (`(` used to cause a 500), and `sortBy` accepts
  only listed fields.
- The seed script refuses to run in production, because it deletes all data.

- Invites store only a hash of the token. An admin can create a new link, which
  replaces the old one, or cancel an invite.
- Users can list their sessions and end them. Ending a session stops its access
  token at once. Signing out now ends only the current session.
- Admins can browse the audit log by person, action and date.
- Tests, type check and build run on every pull request.

Pending invites created before this change stop working, because the database
held the token itself. Use **New link** on each of them after deploying.

## Known gaps, in priority order

1. **Invite links are not emailed.** The admin copies the link and sends it.
   Emailing needs a mail provider and a verified domain.
2. **Rate limits live in process memory**, so on serverless they reset and are not
   shared. Use a shared store such as Redis.

## Milestones

| Milestone | Done when |
|---|---|
| 1. Shared rate limits | Limits hold across serverless instances |
| 2. Invite email | The link reaches the invited person without the admin copying it |
| 3. Docs | OpenAPI page, screenshots, and a short note on why rotation works this way |

## Interview notes

- **Why one document per login?** Rotation is one atomic compare-and-set, so two
  simultaneous refreshes cannot both succeed.
- **What is the cost?** If a response is lost after rotation, the user has to sign
  in again. That was accepted in return for detecting stolen tokens.
- **Why the lock in the client?** Two tabs refreshing together would look like
  token theft. The Web Locks API makes the second tab wait.
