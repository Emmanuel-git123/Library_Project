# 02 Department-scoped Admins and the invite chain

Ticket: `.scratch/rebuild/issues/02-departments-and-invite-chain.md`

## What changed

| Area | Before | After |
|---|---|---|
| Roles | `ADMIN`, `HEAD_ADMIN`. Register always made an `ADMIN`, so no Head Admin could ever exist | `LIBRARY_ADMIN`, `HEAD_ADMIN`, `ADMIN` |
| Admin's department | None | `departmentId`, required for everyone except the Library Admin |
| Invite | Email + token | Email + **hash** of the token + the `role` and `departmentId` it grants |
| Who invites whom | Any Head Admin could invite anyone, as `ADMIN` | Library Admin invites one Head Admin per department. A Head Admin invites Admins into their own department only. An Admin invites nobody |
| Invite order | Email sent, **then** invite saved | Invite saved, then `InviteSent` emitted; if the email fails, the invite is removed and the API answers 502 |
| Registering | Read the invite, create the Admin, mark the invite used | Atomically claim the invite, then create the Admin with the invite's role and department; give the invite back if that fails |
| First account | Had to be inserted by hand | `npm run seed:library-admin` creates the Library Admin from `LIBRARY_ADMIN_*` env vars |
| `/api/depts` writes | Open to anyone, even anonymous | Library Admin only |
| `/api/users` (Persons) writes | Open to anyone, even anonymous | Admins and Head Admins only |
| JWTs | `jwt.sign` in the controller, `jwt.verify` in the middleware | One `tokens` module with `sign(claims)` and `verify(token)` |
| Side effects | Email sent from the controller | `domainEvents.emit('InviteSent')`; a handler calls `mailer.send({to, subject, html})` |
| Invite route | `POST /api/auth/accept-invite` | `POST /api/auth/invites` (the old path still works for the current frontend) |

New code lives in two modules (ADR 0004):

```
src/modules/access/   tokens, mailer, inviteService, authService, middleware (requireAuth, requireRole)
src/modules/events/   domainEvents (emit, on, onAny)
```

Each exposes only its `index.js`. The routes and tests import `../modules/access`, never the files inside.

## Why

- **Department scoping needs a department.** Ticket 04 will check "is this thesis in your department?". That's impossible until every Admin has a `departmentId`.
- **The invite decides, not the person registering.** If the register form sent the role, anyone with a link could make themselves a Head Admin. Storing role and department on the invite means the inviter's authority is checked once, when the invite is made.
- **Anonymous delete on departments and Persons** was finding 3 (Critical) in the architecture review.
- **Saving before emailing** fixes finding 7: the old order could email a link that never worked.

## Concepts to be able to explain

**Authentication vs authorisation.** `requireAuth` answers "who are you?" (checks the JWT). `requireRole` answers "may your *kind* of account do this at all?". The service answers the finer question, "may *you* grant *this* role in *this* department?". Three layers, each simple.

**Claims in a JWT.** The token now carries `role` and `departmentId`, so a guard can decide without a database read. The cost: a change of role takes effect only when the token expires (finding 9; ticket 08 shortens tokens).

**Hashing tokens at rest.** An invite token is a password that lasts a day. Store `sha256(token)` and compare hashes, just as with passwords, so a leaked database backup can't be used to register. (SHA-256 is fine here rather than bcrypt because the token is 32 random bytes, so it can't be guessed by brute force.)

**Atomic claim (a compare-and-set).** `findOneAndUpdate({ tokenHash, used: false, ... }, { used: true })` checks and flips in one database operation. If two people click the same link at the same moment, only one update matches; the other gets 400. "Read, then check in JavaScript, then write" has a race between the read and the write.

**Compensating actions.** Without a transaction, when step 2 fails you undo step 1 by hand: delete the invite if the email fails; un-claim the invite if creating the Admin fails. Week 2 replaces this with a MongoDB transaction plus an outbox (ADR 0003).

**Domain events as a seam.** The invite service says *what happened* (`InviteSent`), not *what to do about it* (send an email). Today a handler sends the email inline. In Week 2 `emit` writes an outbox record instead and a worker sends it, and the Activity Log reads the same events. The invite service doesn't change.

**Ports and adapters (the mailer).** `mailer.send({to, subject, html})` is the port; Gmail SMTP is today's adapter. Ticket 07 swaps in Brevo's HTTP API by changing one function. Tests plug in an in-memory inbox with `mailer.useTransport(fn)`.

**Idempotent seed script.** Running `seed:library-admin` twice does nothing the second time. Deploy scripts get re-run; they must be safe to re-run.

**Test-first.** The tests were committed before the code (the first commit on this branch fails). They pin the rules the ticket lists: an HoD can't invite into another department, an Admin can't invite, expired and used invites are rejected, and the new Admin gets the invite's role and department.

## Not done here (on purpose)

- The frontend invite page has no department picker yet, so the Library Admin can invite a Head Admin only through the API for now. The UI redesign will add it.
- Login still says "User not found" vs "Incorrect password" (finding 8, ticket 08).
- The token still includes `status`; deactivating an Admin still waits for token expiry (ticket 08).
