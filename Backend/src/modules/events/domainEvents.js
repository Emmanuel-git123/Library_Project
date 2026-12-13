// The one place where "something meaningful happened" is announced.
//
// Week 1: emit() runs each handler inline, in the same request, and waits for
// it. If a handler throws, emit() throws, so the caller can undo its change.
// Week 2: emit() will instead write an outbox record inside the same MongoDB
// transaction as the change (ADR 0003), and a worker runs the handlers later.
// Callers don't change: they keep calling emit(name, payload).
//
// Event names in use: InviteSent, AdminJoined (ticket 02); ThesisArchived,
// ThesisPublished, ConsentChanged (ticket 05); ThesisDeleted (ticket 08).

const handlers = new Map(); // name -> Set of handler functions
const anyHandlers = new Set(); // handlers that see every event (tests, Activity Log)

function on(name, handler) {
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name).add(handler);
  return () => handlers.get(name).delete(handler);
}

function onAny(handler) {
  anyHandlers.add(handler);
  return () => anyHandlers.delete(handler);
}

async function emit(name, payload) {
  for (const handler of anyHandlers) await handler(name, payload);
  for (const handler of handlers.get(name) || []) await handler(payload);
}

module.exports = { emit, on, onAny };
