# 08 Hardening quick wins

**Blocked by:** 02, 04 (the routes and services must exist first)

From [docs/architecture-review.md](../../../docs/architecture-review.md):

- Validate request bodies with a schema library (zod) in one middleware. Updates use `$set` on validated fields only, with `runValidators`.
- Add a central error-handling middleware and a `GET /api/health` endpoint.
- Login returns the same "Invalid email or password" error for both cases. Rate-limit `/api/auth/*`.
- Paginate thesis and person listings. Add indexes on `{departmentId, year}`, `{degreeType}`, and `{'contributors.person'}`.
- Deleting a thesis also deletes its S3 object, through the `storage` module.
- Bundle the pdf.js worker locally instead of loading it from unpkg.
- Remove the dead code: Cloudinary, `firebase-admin`, `exp.js`, `multer-storage-cloudinary`, the duplicate cmdk and PDF libraries.
- **If approved:** move the auth token to an httpOnly cookie, served same-origin through a Vercel `/api` rewrite, with a 15-minute access token and a refresh cookie.
