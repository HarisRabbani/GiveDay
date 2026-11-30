# Security

GiveDay handles account credentials, volunteer schedules and contact information. The
backend enforces access rules on every request and keeps private information out of public
responses.

## Application controls

- **Sessions:** opaque server-side sessions use an HttpOnly, SameSite cookie. Login rotates
  the session identifier. Sessions are invalidated when the account is suspended.
- **CSRF:** every authenticated mutation checks the `XSRF-TOKEN` cookie against the
  `X-XSRF-TOKEN` header.
- **Passwords:** BCrypt password hashing, with a configurable work factor.
- **Authorization:** platform roles, organisation membership and object ownership are
  checked by backend services. Hiding a button in the frontend is not an access control.
- **Input and output:** request bodies are validated, SQL is parameterised, user content is
  returned as text, and errors use problem responses without stack traces or database
  details.
- **Rate limits:** login, registration, password reset, messaging and reports have
  configurable limits.
- **Proxy trust:** forwarded client addresses are accepted only from peers listed in
  `TRUSTED_PROXIES`.
- **Uploads:** content is identified from its bytes, images are re-encoded to remove
  metadata, generated storage names are used, and upload size and dimensions are bounded.
- **Browser policy:** security headers include a restrictive content security policy,
  `X-Content-Type-Options`, frame protection and a referrer policy.
- **Audit:** moderation decisions and role changes are recorded with actor, action and
  reason.

## Production configuration

1. Set `APP_PROFILES=prod` and serve the app behind HTTPS.
2. Set `COOKIE_SECURE=true` and use strong database credentials.
3. Set `APP_URL` to the public origin and configure a trusted SMTP provider.
4. Keep demo data disabled. Create the first platform administrator with the bootstrap
   settings, then remove those settings.
5. Keep uploads and PostgreSQL data on persistent, backed-up storage.
6. Disable OpenAPI endpoints if they are not needed in production.

All environment settings are documented in `.env.example`.
