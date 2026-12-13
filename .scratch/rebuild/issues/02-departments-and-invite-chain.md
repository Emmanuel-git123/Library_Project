# 02 Department-scoped Admins and the invite chain

**Blocked by:** 01

- Add `departmentId` to Admin. Add a `LIBRARY_ADMIN` role.
- An invite stores the role and department it grants. The Library Admin can invite only Head Admins (one per department). A Head Admin can invite only Admins, to their own department.
- Registering consumes the invite and creates the Admin with the invite's role and department.
- Add a seed script that creates the Library Admin from environment variables.
- Lock down the routes: departments can be written only by the Library Admin, and Persons only by Admins.
- Introduce the `tokens` module (sign and verify) and `domainEvents.emit`. Emit `InviteSent` and `AdminJoined`. In this ticket the email is sent inline by the event handler.

**Tests:** an HoD can't invite into another department, an Admin can't invite at all, an expired or used invite is rejected, and the registered Admin gets the invite's role and department.
