# ethesis@nitt

A public archive of theses produced at NIT Trichy, run by the central library. Staff archive each thesis; the public can browse and search them.

## Language

### People

**Person**:
Someone named on a thesis, such as a student or a professor. A Person never logs in. Students have no accounts; an Admin archives theses on their behalf.
_Avoid_: User, Author (as a kind of person), Supervisor (as a kind of person)

**Author**:
The role a Person plays on a thesis they wrote. A thesis can have several Authors.
_Avoid_: Student, writer

**Supervisor**:
The role a Person plays on a thesis they guided. A thesis's Guide and Co-Guide are both simply Supervisors. One Person can be the Author of one thesis and the Supervisor of another.
_Avoid_: Guide, Co-Guide, advisor, professor

**Roll Number**:
A student's institute number (e.g. 401120052). It identifies a student Person uniquely; professors have none and are matched by name within their department, confirmed by an Admin.

**Library Admin**:
The central library account that invites each department's Head Admin.

**Admin**:
A department staff member or professor who logs in to archive theses for their own department only. Admins join only by invitation from their Head Admin. An Admin account is separate from any Person record for the same professor.
_Avoid_: User

**Head Admin**:
The Head of a Department (HoD), who decides which staff and professors in that department become Admins.
_Avoid_: HoD (in code), super admin

### Theses

**Thesis**:
A single archived piece of work (a project report, dissertation or thesis) with its PDF and metadata.
_Avoid_: Paper, document, upload

**Degree Type**:
The programme a thesis was submitted for: B.Tech, M.A., M.Sc., M.Tech, M.Tech by Research or Ph.D.

**Department**:
The academic department a thesis belongs to.

**Public Access Consent**:
The Author's permission for the public to read the full text of their thesis in the browser. The Author tells an Admin, and the Admin records it. Without consent, only the thesis's metadata is public. It exists to reduce forgery and copying of theses.

**Publishing**:
Making a thesis visible to the public. The Admin who archived it checks its details and publishes it. There is no separate reviewer.
_Avoid_: allowDownload (field name), permission

### Oversight

**Activity Log**:
The department's history of who archived, published, edited or deleted a thesis, who changed Public Access Consent, and who invited whom. Only the Head Admin can see it.
_Avoid_: logs, audit trail, history
