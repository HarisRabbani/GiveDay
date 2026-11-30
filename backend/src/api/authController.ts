import type { RouteRegistry } from '../http/router.js';
import { v } from '../http/validation.js';
import { authenticate } from '../security/authentication.js';
import { rateLimiter } from '../security/rateLimiter.js';
import { clientIdentity } from '../security/securityChain.js';
import { ApiException } from '../support/apiException.js';
import * as authService from '../service/authService.js';
import * as currentUserService from '../service/currentUserService.js';
import { PASSWORD_MIN_LENGTH } from '../service/passwordPolicy.js';

const TAG = 'Authentication';

const RegisterRequest = v.object({
  email: v.string().notBlank().email().max(320),
  password: v.string().notBlank().size(PASSWORD_MIN_LENGTH, 200),
  displayName: v.string().notBlank().max(120),
  telephone: v.string().max(40),
});

const LoginRequest = v.object({
  email: v.string().notBlank().email(),
  password: v.string().notBlank(),
});

const EmailRequest = v.object({
  email: v.string().notBlank().email(),
});

const TokenRequest = v.object({
  token: v.string().notBlank(),
});

const ResetPasswordRequest = v.object({
  token: v.string().notBlank(),
  newPassword: v.string().notBlank().size(PASSWORD_MIN_LENGTH, 200),
});

const ChangePasswordRequest = v.object({
  currentPassword: v.string().notBlank(),
  newPassword: v.string().notBlank().size(PASSWORD_MIN_LENGTH, 200),
});

/**
 * Authentication and account recovery. Sign-out is handled by the security chain at
 * `POST /api/auth/logout`.
 */
export function authRoutes(routes: RouteRegistry): void {
  // The CSRF cookie is issued by the security chain on any response; this endpoint is the
  // harmless request the SPA makes to receive it before its first mutating call.
  routes.get('/api/auth/csrf', { tag: TAG, summary: 'Prime the XSRF-TOKEN cookie', status: 204 }, async () => undefined);

  routes.post(
    '/api/auth/register',
    { tag: TAG, summary: 'Register a volunteer account', status: 201, body: RegisterRequest },
    async ({ req, body }) => {
      rateLimiter.checkRegistration(clientIdentity(req));
      return authService.register(body!);
    },
  );

  routes.post(
    '/api/auth/login',
    { tag: TAG, summary: 'Sign in and establish a session', body: LoginRequest },
    async ({ req, body }) => {
      const { email, password } = body!;
      // Limited per address and per client, so neither a single account nor a single
      // source can be used to grind through passwords.
      rateLimiter.checkLogin(email!.toLowerCase());
      rateLimiter.checkLogin(clientIdentity(req));
      const principal = await authenticate(email!, password!);
      if (!principal) {
        // Deliberately identical for an unknown account, a wrong password and a suspended
        // account: no account enumeration through this endpoint.
        throw new ApiException(
          401,
          'invalid_credentials',
          'That email address and password do not match an active account',
        );
      }
      // A caller that already had a session gets a new id; one arriving without a
      // session gets a fresh one, which cannot have been fixed by an attacker.
      req.giveday.session.signIn(principal);
      await authService.recordLogin(principal.id);
      return currentUserService.describe(principal.id);
    },
  );

  routes.get('/api/auth/me', { tag: TAG, summary: 'The signed-in user' }, async (ctx) =>
    currentUserService.describe(ctx.userId()),
  );

  routes.post(
    '/api/auth/verify-email',
    { tag: TAG, summary: 'Confirm an email address using the emailed token', status: 204, body: TokenRequest },
    async ({ body }) => {
      await authService.verifyEmail(body!.token!);
    },
  );

  routes.post(
    '/api/auth/resend-verification',
    { tag: TAG, summary: 'Send a fresh verification email', status: 202, body: EmailRequest },
    async ({ req, body }) => {
      rateLimiter.checkPasswordReset(clientIdentity(req));
      rateLimiter.checkPasswordReset(body!.email!.toLowerCase());
      await authService.resendVerification(body!.email!);
    },
  );

  routes.post(
    '/api/auth/forgot-password',
    { tag: TAG, summary: 'Start password recovery', status: 202, body: EmailRequest },
    async ({ req, body }) => {
      rateLimiter.checkPasswordReset(clientIdentity(req));
      rateLimiter.checkPasswordReset(body!.email!.toLowerCase());
      // Always 202, whether or not the address is registered.
      await authService.forgotPassword(body!.email!);
    },
  );

  routes.post(
    '/api/auth/reset-password',
    { tag: TAG, summary: 'Set a new password using the emailed token', status: 204, body: ResetPasswordRequest },
    async ({ body }) => {
      await authService.resetPassword(body!.token!, body!.newPassword!);
    },
  );

  routes.post(
    '/api/auth/change-password',
    { tag: TAG, summary: "Change the signed-in user's password", status: 204, body: ChangePasswordRequest },
    async (ctx) => {
      await authService.changePassword(ctx.userId(), ctx.body!.currentPassword!, ctx.body!.newPassword!);
      // A password change should not leave the old session usable elsewhere.
      ctx.req.giveday.session.rotate();
    },
  );
}
