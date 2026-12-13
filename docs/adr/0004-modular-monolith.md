# One codebase and one deployable, with API and worker as two entry points

ethesis is a low-traffic archive maintained by one developer and likely to be self-hosted by a college. So it stays a modular monolith: one Express codebase, organised into modules (theses, people, admins and invites, storage, tokens, domain events). It has two entry points. `api` serves HTTP. `worker` runs the outbox relay and the queue consumers. On free hosting, both run in one process. On college servers, they run as separate containers from the same image. Splitting into separate services was rejected, because it would add deployment work, network failure modes and duplicated configuration, with no scaling need to justify it.

## Modules

- **catalogue**: theses, Persons, departments, publishing, Public Access Consent
- **access**: Admins, invites, tokens
- **ingestion**: PDF storage and metadata extraction, including OCR later
- **events**: domain events, the outbox, the Activity Log

Each module lives in its own folder and exposes only its `index.js`. A lint rule fails the build when one module imports another module's internal files. That rule is what keeps this a *modular* monolith and not just a monolith.
