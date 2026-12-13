# 01 Fix the build, config hygiene, and a test harness

**Blocked by:** none

Everything else depends on being able to build and test.

- Make the frontend's `@/components/ui` imports resolve on Linux by renaming `src/Components` to `src/components`, so the folder name matches the imports. `vite build` must pass.
- Read the API base URL from `VITE_API_URL` instead of the 18 hard-coded `http://localhost:8081` strings, using one shared `api` helper.
- The backend reads `PORT`, `CORS_ORIGIN` and its other settings from the environment. Remove the startup lines that print AWS keys to the console. Add `.env.example` files for both apps.
- Rename the middleware files that have a trailing space in their names.
- Test harness: Vitest + Supertest against a real MongoDB. Export the Express `app` separately from `listen`. Add `npm test`. Write the first test: `GET /api/thesis` returns 200.

**Done when:** `npm run build` passes in Frontend, `npm test` passes in Backend, and no secrets are logged.
