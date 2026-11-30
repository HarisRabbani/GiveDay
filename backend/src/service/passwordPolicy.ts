/**
 * The password policy every account password must satisfy. Enforced on the request
 * schemas (a normal validation error) and again in the services, since a schema can be
 * bypassed by anything that does not go through the validated entry point.
 */
export const PASSWORD_MIN_LENGTH = 10;

export function isValidPassword(password: string | null | undefined): boolean {
  return typeof password === 'string' && password.length >= PASSWORD_MIN_LENGTH;
}
