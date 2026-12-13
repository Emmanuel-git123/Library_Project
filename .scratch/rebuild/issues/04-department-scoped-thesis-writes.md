# 04 Admins write only their own department's theses

**Blocked by:** 02, 03

- Archiving, editing and deleting a thesis require an active Admin or Head Admin, and the thesis's department must match theirs.
- The thesis's department comes from the Admin's account, not from the request body.

**Tests:** an Admin from another department gets 403 on edit and delete; an anonymous caller gets 401.
