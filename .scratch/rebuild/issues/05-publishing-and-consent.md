# 05 Publishing, Public Access Consent, and closing the PDF link gap

**Blocked by:** 03

- Change the thesis statuses to `draft` and `published`. Extraction stays synchronous for now, so the extracting and awaiting-review statuses go away; Week 2 can add an `extracting` status back.
- Replace `allowDownload` with `consent: { given, recordedBy, recordedAt }`.
- Add endpoints for an Admin to publish a thesis and to set or withdraw consent. Emit `ThesisPublished` and `ConsentChanged`.
- Public list and detail endpoints show only published theses.
- `GET /api/thesis/pdf/:id` returns 404 unless the thesis is published, 403 unless it has consent, and otherwise a 10-minute signed link via `storage`.
- Frontend: the reader route (`/view/pdf/:id`) becomes **public**. It currently sits behind `ProtectedRoute`, and the detail page redirects to login. Show a "Read" button without login when the thesis has consent. Add publish and consent controls on the Admin side.

**Tests:** a draft is invisible to the public; a published thesis without consent is listed but its PDF link returns 403; withdrawing consent stops new links from being issued.
