# 05: Publishing, Public Access Consent, and closing the PDF link gap

## What changed

- A thesis's `status` is now just **`draft`** or **`published`** (default `draft`). Publishing records `publishedAt` and `publishedBy`.
- `allowDownload` is gone. It is replaced by **`consent: { given, recordedBy, recordedAt }`**: whether the Author gave Public Access Consent, which Admin recorded it, and when.
- New endpoints, for an active Admin or Head Admin of the thesis's own department. They are checked by ticket 04's `assertCanWrite`, the same guard as edit and delete:
  - `POST /api/thesis/:id/publish` emits **`ThesisPublished`**.
  - `PUT /api/thesis/:id/consent` with `{ "given": true | false }` emits **`ConsentChanged`**.
- **`GET /api/thesis/pdf/:id`** (public) now goes through `thesisService.getReadLink`. It returns **404** for a draft, **403** without consent, and otherwise a link that expires in **10 minutes**.
- **Public list and detail show only published theses.** Each thesis's own Admins also see their drafts, through an optional token (`optionalAuth`). The public never sees the S3 key (`pdfUrl`) or who recorded consent. They see only `consent: { given }`.
- Archiving always creates a draft. The upload form's "Allow Download" switch became "The Author has given Public Access Consent", which records consent at the same moment.
- The general edit route (`PUT /api/thesis/:id`) can no longer change status or consent.
- **Frontend:** the reader (`/view/pdf/:id`) no longer requires login. The detail page shows **Read** when a thesis is published and has consent, and explains why when it doesn't. A new **Manage Theses** page (`/admin/theses`) lists your department's theses, with Publish buttons and consent checkboxes.

## Why

The old `getSignedURL` checked nothing. Anyone with a thesis id could get a working S3 link, whatever the student had agreed to. The consent promise was only enforced by hiding a button in the UI, and **hiding a button is not access control**. At the same time, the reader sat behind login, so the public couldn't read even a consented thesis. This ticket moves the rule to the one place that can enforce it: the server, at the moment it issues the link.

## Concepts to be able to explain

- **Authorize where the secret is issued.** The S3 bucket is private, and the only way in is a presigned URL, which only `getReadLink` hands out. So that one function is the gate, and it checks status and consent on *every* request. The frontend's Read button is a convenience, not security.
- **404 vs 403.** A draft answers 404 to the public, not 403, because "forbidden" would admit the thesis exists. A published thesis without consent answers 403, because its metadata is already public and the honest answer is "this exists, but you may not read it".
- **Presigned URLs and their limit.** A presigned URL is a link signed with the server's AWS key that works for a fixed time and needs no login. Withdrawing consent stops *new* links at once. A link already issued keeps working until it expires, which is up to 10 minutes. That's why links are short-lived. Revoking instantly would need the PDF to stream through our server, at the cost of bandwidth.
- **A small state machine.** `draft → published` is the only transition. Making `status` and `consent` changeable only through their own endpoints, never through the general edit route, means every change goes through one function that checks permissions and emits an event.
- **Idempotent commands.** Publishing an already-published thesis, or setting consent to its current value, saves nothing and emits nothing. A double click or a retried request can't produce duplicate events. That matters in Week 2, when events become outbox jobs and Activity Log entries.
- **Domain events as the seam.** `ThesisPublished` and `ConsentChanged` go through `domainEvents.emit`. Today nothing listens to them. In Week 2 the HoD Activity Log reads them, with no change to this code.
- **Data minimisation in responses.** `presentFor(thesis, viewer)` gives the public a smaller view: no storage key, no `publishedBy`, and no `recordedBy`. Staff of the thesis's department get the full record.
- **Optional authentication.** `optionalAuth` reads a token if there is one, and treats a missing or bad token as anonymous, never as a 401. A public endpoint can then show more to staff without locking anyone out.

## Tests (Backend/test/publishing.test.mjs)

- The model has only `draft` and `published`, defaults to draft, and has `consent` instead of `allowDownload`.
- A draft isn't listed publicly, and its detail and PDF link return 404 (and no link is signed). Its own department's Admin sees it, and another department's Admin doesn't.
- Archiving creates a draft even if the form says `status=published`, and records consent with the Admin and the time.
- A published thesis without consent is listed and has a detail page, but its PDF link returns 403.
- The public response never contains `pdfUrl` or who recorded consent.
- A published thesis with consent gets a signed link valid for 600 seconds, without login.
- After consent is withdrawn, the next PDF link request returns 403.
- Publish and consent need a login (401) and an Admin or Head Admin of the same department (403). The Library Admin can't use them either. A missing thesis returns 404.
- `ThesisPublished` and `ConsentChanged` are emitted once, and not again for a repeat no-op.
- The general edit route can't publish a thesis or change its consent.

The test fixture now creates published theses by default, so older listing tests still see them.
