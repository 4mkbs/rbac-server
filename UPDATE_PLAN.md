# From the RBAC project to Keyroster

This branch replaces the project management demo with an access manager.

| Kept | Removed | New |
|---|---|---|
| Sign-in, rotating refresh tokens, sessions, invites, history, tests, CI | Projects, the Admin and Staff roles | Organizations, people, apps, access, CSV import, Owner and Member roles |

## Next

| Step | Done when |
|---|---|
| GitHub, read only | The map matches a test organization |
| Requests and automatic end | GitHub access ends on time and is checked by reading GitHub again |
| Leaving and review | Each closed account has proof, and access is reviewed every quarter |

## Before deploying

1. Use a new, empty database.
2. Set `FRONTEND_URL`, `JWT_SECRET` and `JWT_REFRESH_SECRET`. The address of the old
   website is no longer trusted by default.
3. Point `/api` in the website's `vercel.json` to the new API. It still points to the
   live RBAC API, so a preview of the website branch would call that.
4. Confirm that rate limits count each visitor, not the proxy.
5. Confirm new email addresses before opening sign-up to the public.
