import { describe, expect, it } from 'vitest';
import { insert, query } from '../../src/db/db.js';
import type { InvitationStatus } from '../../src/domain/enums.js';
import type { AppUserRow } from '../../src/domain/rows.js';
import { forOrganisation } from '../../src/service/volunteerContactService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday, unique } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * A volunteer's email is private by default, and stays private unless they say otherwise.
 * "A setting that does nothing" and "a setting that leaks" are both bad, and only a test
 * tells them apart, so each branch is pinned down here.
 */
describe('volunteer contact visibility', () => {
  const ctx = useTestApp();

  async function scene(name: string) {
    const organisation = await ctx.factory.verifiedOrganisation(`${name} Trust`);
    const staff = await ctx.factory.volunteer(unique(`${name}-staff`));
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const volunteer = await ctx.factory.volunteer(unique(`${name}-volunteer`));
    const opportunity = await ctx.factory.approvedOpportunity(organisation, `${name} day`);
    const slot = await ctx.factory.slot(opportunity, daysFromToday(30), '09:00:00', '16:00:00', 5);
    return { organisation, staff, volunteer, opportunity, slot };
  }

  type Scene = Awaited<ReturnType<typeof scene>>;

  /** Records an invitation from the organisation to the volunteer, in the given state. */
  async function invitation(s: Scene, status: InvitationStatus) {
    const post = await ctx.factory.approvedAvailabilityPost(s.volunteer);
    await insert('invitation', {
      organisationId: s.organisation.id,
      opportunityId: s.opportunity.id,
      slotId: s.slot.id,
      availabilityPostId: post.id,
      recipientUserId: s.volunteer.id,
      invitedByUserId: s.staff.id,
      status,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
  }

  async function setSharing(volunteer: AppUserRow, share: boolean) {
    await query('update volunteer_profile set share_contact_with_verified = $2 where user_id = $1', [volunteer.id, share]);
  }

  it('shows the email after an accepted invitation when sharing is on', async () => {
    const s = await scene('Shared');
    await setSharing(s.volunteer, true);
    await invitation(s, 'ACCEPTED');
    const contact = await forOrganisation(s.staff.id, s.organisation.id, s.volunteer.id);
    expect(contact.shared).toBe(true);
    expect(contact.email).toBe(s.volunteer.email);
  });

  it('reveals nothing when sharing is off, even after an accepted invitation', async () => {
    const s = await scene('Private');
    await setSharing(s.volunteer, false);
    await invitation(s, 'ACCEPTED');
    const contact = await forOrganisation(s.staff.id, s.organisation.id, s.volunteer.id);
    expect(contact.shared).toBe(false);
    expect(contact.email).toBeNull();
  });

  it('reveals nothing when the invitation was never accepted', async () => {
    const s = await scene('Pending');
    await setSharing(s.volunteer, true);
    await invitation(s, 'PENDING');
    const contact = await forOrganisation(s.staff.id, s.organisation.id, s.volunteer.id);
    expect(contact.shared).toBe(false);
    expect(contact.email).toBeNull();
  });

  it('does not treat a declined invitation as consent', async () => {
    const s = await scene('Declined');
    await setSharing(s.volunteer, true);
    await invitation(s, 'DECLINED');
    const contact = await forOrganisation(s.staff.id, s.organisation.id, s.volunteer.id);
    expect(contact.shared).toBe(false);
    expect(contact.email).toBeNull();
  });

  it('does not extend consent given to one organisation to another', async () => {
    const accepted = await scene('Trusted');
    await setSharing(accepted.volunteer, true);
    await invitation(accepted, 'ACCEPTED');
    // A second, unrelated organisation asks about the same volunteer.
    const stranger = await ctx.factory.verifiedOrganisation('Stranger Trust');
    const strangerStaff = await ctx.factory.volunteer(unique('stranger-staff'));
    await ctx.factory.member(stranger, strangerStaff, 'ADMIN');
    const contact = await forOrganisation(strangerStaff.id, stranger.id, accepted.volunteer.id);
    expect(contact.shared).toBe(false);
    expect(contact.email).toBeNull();
  });

  it('does not let somebody outside the organisation ask at all', async () => {
    const s = await scene('Outsider');
    await setSharing(s.volunteer, true);
    await invitation(s, 'ACCEPTED');
    const outsider = await ctx.factory.volunteer(unique('outsider'));
    await expect(forOrganisation(outsider.id, s.organisation.id, s.volunteer.id)).rejects.toBeInstanceOf(ApiException);
  });
});
