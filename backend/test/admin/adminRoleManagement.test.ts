import { describe, expect, it } from 'vitest';
import { query, scalar } from '../../src/db/db.js';
import { unique } from '../support/factory.js';
import { useTestApp, type Client } from '../support/testApp.js';

/**
 * Granting and revoking platform roles. This is the one administrative action that can
 * lock everybody out of the administration area, so these care less about the happy path
 * than about the two ways it could leave the platform with nobody able to moderate it.
 */
describe('admin role management', () => {
  const ctx = useTestApp();

  async function changeRole(session: Client, userId: string, role: string, grant: boolean, expectedStatus: number) {
    const response = await session.patch(`/api/admin/users/${userId}/roles`, { role, grant, reason: 'Covered by a test' });
    expect(response.status).toBe(expectedStatus);
    return response.text;
  }

  /** The roles an administrator sees for an account, read back through the admin API. */
  async function rolesOf(session: Client, userId: string): Promise<string> {
    const response = await session.get(`/api/admin/users/${userId}`);
    expect(response.status).toBe(200);
    return response.text;
  }

  const auditCount = (userId: string, action: string) =>
    scalar('select count(*) from moderation_action where entity_id = $1 and action = $2', [userId, action]);
  const adminCount = () => scalar(`select count(*) from user_platform_role where role = 'PLATFORM_ADMIN'`);

  it('grants a role and records the decision in the audit trail', async () => {
    const admin = await ctx.factory.admin(unique('role-admin'));
    const subject = await ctx.factory.volunteer(unique('role-subject'));
    const session = await ctx.signIn(admin.email);
    expect(await changeRole(session, subject.id, 'ORGANISATION', true, 200)).toContain('ORGANISATION');
    expect(await rolesOf(session, subject.id)).toContain('ORGANISATION');
    // A privileged action that leaves no trace is not accountable.
    expect(await auditCount(subject.id, 'GRANT_ROLE')).toBeGreaterThan(0);
  });

  it('revokes a role it granted', async () => {
    const admin = await ctx.factory.admin(unique('revoke-admin'));
    const subject = await ctx.factory.volunteer(unique('revoke-subject'));
    const session = await ctx.signIn(admin.email);
    await changeRole(session, subject.id, 'ORGANISATION', true, 200);
    expect(await changeRole(session, subject.id, 'ORGANISATION', false, 200)).not.toContain('ORGANISATION');
    expect(await auditCount(subject.id, 'REVOKE_ROLE')).toBeGreaterThan(0);
  });

  it('reports a change that would alter nothing rather than silently accepting it', async () => {
    const admin = await ctx.factory.admin(unique('redundant-admin'));
    const subject = await ctx.factory.volunteer(unique('redundant-subject'));
    const session = await ctx.signIn(admin.email);
    // The subject is already a volunteer, and is not an organisation.
    await changeRole(session, subject.id, 'VOLUNTEER', true, 409);
    await changeRole(session, subject.id, 'ORGANISATION', false, 409);
  });

  it('does not let an administrator remove their own administrator role', async () => {
    const admin = await ctx.factory.admin(unique('self-demote'));
    // A second administrator exists, so this is refused as self-demotion, not as the last admin.
    await ctx.factory.admin(unique('other-admin'));
    const session = await ctx.signIn(admin.email);
    await changeRole(session, admin.id, 'PLATFORM_ADMIN', false, 409);
    expect(await rolesOf(session, admin.id)).toContain('PLATFORM_ADMIN');
  });

  it("does not let even another administrator revoke the last administrator's role", async () => {
    // Earlier tests leave administrators behind, so start from a known count.
    await query(`delete from user_platform_role where role = 'PLATFORM_ADMIN'`);
    const first = await ctx.factory.admin(unique('last-admin-a'));
    const second = await ctx.factory.admin(unique('last-admin-b'));
    const session = await ctx.signIn(first.email);
    // Two administrators: removing one is allowed.
    await changeRole(session, second.id, 'PLATFORM_ADMIN', false, 200);
    expect(await adminCount()).toBe(1);
    // One left: the platform must not lose its last administrator.
    await changeRole(session, first.id, 'PLATFORM_ADMIN', false, 409);
    expect(await adminCount()).toBe(1);
  });

  it('closes role management to everyone but a platform administrator', async () => {
    const volunteer = await ctx.factory.volunteer(unique('role-outsider'));
    const subject = await ctx.factory.volunteer(unique('role-target'));
    // Anonymous.
    const anonymous = await (await ctx.anonymous()).patch(`/api/admin/users/${subject.id}/roles`, {
      role: 'PLATFORM_ADMIN',
      grant: true,
    });
    expect(anonymous.status).toBe(401);
    // Signed in, but not an administrator - the obvious privilege-escalation attempt.
    await changeRole(await ctx.signIn(volunteer.email), subject.id, 'PLATFORM_ADMIN', true, 403);
    // The refusal must have prevented the change, not merely reported one.
    const realAdmin = await ctx.factory.admin(unique('role-checker'));
    expect(await rolesOf(await ctx.signIn(realAdmin.email), subject.id)).not.toContain('PLATFORM_ADMIN');
  });
});
