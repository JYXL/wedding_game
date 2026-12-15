# Wedding Games V2.2.4 — Admin session restore

## Behavior

- Enter the server's admin token once in `/admin`.
- The backend validates it and issues a random 256-bit session cookie.
- Cookie attributes: `HttpOnly`, `SameSite=Strict`, `Path=/`, 8-hour `Max-Age`; `Secure` is added when the request is HTTPS.
- On later page visits, the frontend calls `GET /api/admin/session`; a valid cookie restores the admin UI without re-entering the token.
- `DELETE /api/admin/session` revokes the current session. The admin UI exposes this as **退出登录**.
- Sessions are in-memory only; restart of the Node service or expiry invalidates them.
- Bearer-token API authentication remains supported for existing scripts and integrations.

## Update

Stop the Wedding Games service, extract the patch ZIP over the project root, then run `npm test` and restart the service. No database migration is required.

## Security

The admin token remains in the server's `DATA_DIR/admin-token.txt`. It is never included in project source, served HTML/JS, or browser localStorage. The browser stores only the opaque session cookie, which JavaScript cannot read.

**Plain HTTP is not secure.** Without TLS, the initial login request and the session cookie can be observed or modified by someone on the network path. Use HTTPS for public access; if HTTP is unavoidable, use only a trusted network and rotate the admin token if exposure is suspected.
