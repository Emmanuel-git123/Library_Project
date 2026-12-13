# 09 Better metadata extraction

## What changed

`Backend/src/modules/ingestion/extractMetadata.js` reads a thesis's front matter (title page, certificate, abstract) and now returns:

```js
{
  fields: { title, abstract, keywords, degreeType, degreeText, year,
            author: { name, rollNumber }, departmentName, departmentId,
            supervisors: [{ name }] },
  missing: ['supervisors', ...]   // fields the Admin must fill in
}
```

`POST /api/thesis/extract` adds `suggestions: { authors: [personId], supervisors: [personId] }`. The upload form ticks the suggested Persons, picks the department, pre-fills "Add a new author" from the title page, and outlines in red every field listed in `missing`.

| Field | Before | After (3 real theses) |
|---|---|---|
| Degree | 0/3 (empty string) | 3/3, mapped to a Degree Type (`PhD`) |
| Year | 2/3 (took a citation year) | 3/3, from the "MAY 2025" line |
| Keywords | first line only, trailing "." kept | whole wrapped list, punctuation trimmed |
| Author, Roll Number, Department | not extracted | 3/3 |
| Supervisors | not extracted | 2/3; the third certificate is a scanned image, so it's reported missing |

## Why it was broken

- **Degree:** `degree\s*of\s*(.*?)(?=\n|$)`. On the title page "of" sits alone on its line, so `\s*` ate the newline, then `(.*?)` lazily matched nothing before the next `\n`. Lazy quantifiers plus a lookahead for "end of line" will happily match the empty string. Fix: allow one line break, then capture the first non-empty line `[^\n]+`.
- **Year:** "take the last 4-digit year in the text" picked a reference from 2000. A heuristic over the whole document is fragile. Fix: anchor on a structural feature, the `^MONTH YYYY$` line, and report missing rather than guess.

## Concepts worth explaining in an interview

- **Pure core, thin shell.** `parseMetadataText(text)` has no I/O, so 33 tests run in milliseconds without a PDF or database. `extractMetadata(buffer)` is the shell that calls pdf-parse. The same split makes the Week 2 move into a background job trivial. This is "functional core, imperative shell".
- **Table-driven tests.** `it.each([...])` runs one test body over many rows (each degree string and its code). Adding a case is one line.
- **Two test layers for private data.** The repo is public, so the real theses can't be committed. Synthetic title pages, written to mimic each real layout, are committed and always run. A second file runs against the real texts and calls `describe.skipIf(!present)` when the folder is absent (`THESIS_FIXTURES_DIR`).
- **Report uncertainty instead of guessing.** Returning `missing` turns silent wrong data into a visible prompt for a human. For an archive, a blank field is better than a wrong year.
- **Matching on identifiers, not names.** Students are matched by Roll Number only, because names repeat. Professors have no ID, so they're only *suggested* by name within the department, and the Admin confirms. Nothing is linked automatically.
- **Normalisation before comparing.** "ELECTRICAL & ELECTRONICS ENGINEERING" vs "Electrical and Electronics Engineering", and "Dr. Lata Iyer" vs "Lata Iyer", are compared through a key function (lower-case, `&`→`and`, titles and dots removed).
- **Module boundaries (ADR 0004).** All of this sits in the ingestion module and is exported from its `index.js`. The controller passes in departments and Persons, so ingestion never imports catalogue's models.

## Known limits

- Scanned pages have no text layer, so their fields come back missing until OCR (planned after Week 2).
- Generated keywords (when there's no "Keywords:" line) are single words from the abstract and often weak. Better keyphrase extraction is a later improvement.
