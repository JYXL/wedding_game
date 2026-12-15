# V2.2.4 Admin session acceptance

- [x] Token is not embedded in HTML or JavaScript.
- [x] Initial login validates the server-side admin token.
- [x] Session cookie is HttpOnly and SameSite=Strict.
- [x] Session expires after 8 hours.
- [x] Reload restores admin session automatically.
- [x] Logout revokes the current session.
- [x] Cross-origin login and logout requests are rejected.
- [x] Admin APIs reject missing, invalid, or expired sessions.
- [x] Existing bearer-token clients remain supported.
- [x] No database schema changes.

Two automated tests are provided in `tests/admin-session.test.js`.
