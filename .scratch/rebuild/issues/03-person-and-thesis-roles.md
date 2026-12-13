# 03 Person with per-thesis Author and Supervisor roles

**Blocked by:** 01

- Rename `User` to `Person`. Remove the fixed `role` and the `thesis` back-reference array from it.
- A Thesis gets `contributors: [{ person, role: 'AUTHOR' | 'SUPERVISOR' }]`, with at least one Author.
- Move thesis rules into `thesisService`. Archiving a thesis is now a single write.
- Introduce the `storage` module and `extractMetadata(buffer)`.
- Update the APIs and pages: the upload form accepts several Authors, and the Authors and Supervisors pages query by role on the thesis. The thesis detail page lists every contributor.

**Tests:** a thesis with two Authors; the same Person as an Author on one thesis and a Supervisor on another; a thesis with no Author is rejected.
