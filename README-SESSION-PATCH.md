# Wedding Games V2.2.4 Admin Session Patch

This patch replaces repeated bearer-token entry with a server-managed browser session. It does not put the admin token into project source, HTML, JavaScript, or browser localStorage.

## Apply

1. Stop the `wedding-games` systemd service.
2. Extract this ZIP over the existing project root (for example `/opt/wedding-games`).
3. Run `npm test`.
4. Restart `sudo systemctl restart wedding-games`.
5. Open `http://PUBLIC_IP:3000/admin` (or your existing HTTPS origin).
6. Enter the server admin token once. Later visits auto-restore for up to 8 hours.

No database migration is required. Existing admin bearer-token API clients remain compatible.

## Session behavior

- Initial login: `POST /api/admin/session/login` with the admin token.
- Restore: `GET /api/admin/session` using the HttpOnly cookie.
- Logout: `DELETE /api/admin/session` revokes the current session.
- Cookie: 8-hour expiry, HttpOnly, SameSite=Strict, Secure when HTTPS is used.
- Sessions are in-memory; restart or expiry requires a new login.
- Cross-origin login/logout requests are rejected.

## Security

The token remains in `DATA_DIR/admin-token.txt` on the server. The browser does not receive the token in page source or JavaScript storage. **Plain HTTP is still unencrypted**: the first login request and session cookie can be intercepted on the network path. Use HTTPS for public internet access; if HTTP is unavoidable, use a trusted network and rotate credentials if exposure is suspected.
