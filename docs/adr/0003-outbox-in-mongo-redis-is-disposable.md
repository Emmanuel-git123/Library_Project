# Background work goes through an outbox in MongoDB; Redis is disposable

Slow or failure-prone work (PDF metadata extraction, S3 uploads, invite emails) runs in background jobs on a BullMQ queue backed by Redis. A request never puts a job on the queue directly. Instead, it writes an outbox record in the same MongoDB transaction as the data change, and a relay moves outbox records onto the queue. An outbox record is closed only after its job finishes. So if Redis loses its data (the free Render Key Value instance keeps everything in memory and can be wiped on restart), the relay simply puts the unfinished records on the queue again. This is why every job handler must be idempotent.

## Consequences

- MongoDB must run as a replica set to support transactions. Atlas does this by default; a local or college-server setup must enable it.
- In the free-tier demo, the relay and the workers run inside the API process. They are kept as separate entry points so they can run as their own processes on college servers.
