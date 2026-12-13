# 04 Admins write only their own department's theses

Ticket: `.scratch/rebuild/issues/04-department-scoped-thesis-writes.md`

## What changed

| Area | Before | After |
|---|---|---|
| Who can archive, edit, delete | Any logged-in account, from any department | An **active** Admin or Head Admin, and only for a thesis in **their own** department |
| Thesis's department on archive | Taken from the form (`departmentId` in the body) | Taken from the Admin's login. The form value is ignored |
| Moving a thesis on edit | An edit could set any `departmentId` | `departmentId` is dropped from edits; a thesis stays in its department |
| Library Admin | Could archive (had a valid token) | 403: they have no department, so there's nothing they can archive into |
| Pending Admin | Could archive if they had a token | 403 |
| Metadata extraction (`/extract`) | Any logged-in account | Admins and Head Admins only |
| Old middleware | `middleware/authMiddleware.js`, `requireActiveAdmin.js` | Deleted; every route uses `requireAuth` / `requireRole` from the access module |

The status codes, in the order they're checked:

1. No or bad token → **401** (`requireAuth`)
2. Wrong kind of account (Library Admin) → **403** (`requireRole`, before multer reads the PDF)
3. Account not active, or no department → **403** (`thesisService.assertCanWrite`)
4. Thesis doesn't exist → **404**
5. Thesis is in another department → **403**

The rule lives in one function, `thesisService.assertCanWrite(actor, departmentId)`, exported from the catalogue module so ticket 05's publish and consent routes can reuse it.

## Why

- **Finding 6** of the architecture review: update and delete only checked "any logged-in Admin", so a CSE Admin could delete an ECE thesis.
- **Never trust the client for authorisation data.** If the form decides the department, an Admin can archive into any department just by editing the request in the browser's dev tools. The server already knows the Admin's department from their login, so it uses that.

## Concepts to be able to explain

**Authorisation in layers.** The route answers "may this *kind* of account write theses at all?" cheaply, before reading a 30 MB upload. The service answers "may *this* Admin change *this* thesis?", which needs the thesis from the database. Keeping the fine-grained rule in the service (not in a route middleware) means every caller of `update` or `remove` gets it, including a future background job or CLI.

**Object-level authorisation (IDOR).** "Insecure Direct Object Reference" is OWASP's name for exactly the old bug: the API checked that you were logged in, but not that the object id in the URL was one *you* may touch. It's the #1 item in the OWASP API Security Top 10 (Broken Object Level Authorization). The fix is always the same shape: load the object, compare its owner (here, its department) with the caller.

**404 before 403.** A missing id gets 404 and a real thesis from another department gets 403. Some APIs answer 404 for both so outsiders can't tell which ids exist. Here thesis ids are public anyway (the catalogue lists them), so the clearer 403 wins.

**Claims vs a database lookup.** The guard reads `role`, `status` and `departmentId` from the JWT, with no extra query. The trade-off (from ticket 02): if an Admin is deactivated or moved, the old token keeps working until it expires. Ticket 08's short-lived tokens shrink that window to minutes. The alternative, loading the Admin on every write, is one more query per request and always fresh.

**Mass assignment.** Copying `req.body` straight into a model lets a client set fields it shouldn't (`departmentId`, `status`). The controller's `thesisFields` is an allow-list, and the service also strips `departmentId` from edits, so the rule holds even if another controller forgets.

## Tests

`Backend/test/departmentScope.test.mjs` (11 tests): another department's Admin and Head Admin get 403 on edit and delete and the thesis is unchanged; anonymous callers get 401 on archive, edit and delete; a same-department Admin can edit and delete; an edit can't move a thesis; missing ids give 404; archive ignores the form's department; pending Admins and the Library Admin get 403; `/extract` is Admins only.
