# 09 Fix and extend metadata extraction

**Blocked by:** 03

Measured against 3 real theses (their text is kept outside the repo in the project's `thesis-fixtures` folder, because the repo is public):

- **Degree is 0/3:** `degree\s*of\s*(.*?)(?=\n|$)` matches empty when "of" ends a line. Match the first non-empty line after "for the award of the degree of" and map it to a Degree Type, e.g. "DOCTOR OF PHILOSOPHY" → Ph.D.
- **Year is 2/3:** taking the last year in the text picked 2000 from a reference. Use the month-year line on the title page, e.g. "MAY 2025".
- **Keywords:** trim trailing punctuation. When there's no "Keywords:" line, fall back to keywords generated from the abstract (as now).
- **New fields from the title page and certificate:** author name, Roll Number, department ("DEPARTMENT OF …", matched to a Department), and every Supervisor (lines naming "Research Supervisor", "Guide" or "Co- Guide").
- Extraction returns `{ fields, missing: [...] }`, and the upload form highlights the missing fields for the Admin.
- Matching: a student is matched by Roll Number. A professor is suggested by name within the department, and the Admin confirms.

**Tests:** table-driven tests over the fixture texts that are skipped when the gitignored fixtures folder is absent. They are backed by small synthetic title pages committed in the repo, which cover each pattern.
