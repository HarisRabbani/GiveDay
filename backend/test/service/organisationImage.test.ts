import { describe, expect, it } from 'vitest';
import * as mediaService from '../../src/service/mediaService.js';
import { ApiException } from '../../src/support/apiException.js';
import { pngFile, unique } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * An organisation's profile images. Beyond "it saves", two things matter: a new image must
 * reach the moderation queue before the public can see it, and somebody outside the
 * organisation must not be able to change its profile.
 */
describe('organisation images', () => {
  const ctx = useTestApp();

  async function scene(name: string) {
    const organisation = await ctx.factory.verifiedOrganisation(`${name} Trust`);
    const member = await ctx.factory.volunteer(unique(`${name}-member`));
    await ctx.factory.member(organisation, member, 'ADMIN');
    return { organisation, member };
  }

  it('lets a member put an image on the profile, where it waits for moderation first', async () => {
    const { organisation, member } = await scene('Gallery');
    const uploaded = await mediaService.upload(member.id, await pngFile('logo'));
    const attached = await mediaService.attachToOrganisation(member.id, organisation.id, {
      mediaId: uploaded.id,
      caption: 'Our team at work',
      sortOrder: 0,
    });
    expect(attached.mediaId).toBe(uploaded.id);
    expect(attached.caption).toBe('Our team at work');
    // Nothing an organisation uploads is public until an administrator has looked at it.
    expect(attached.moderationStatus).toBe('PENDING_APPROVAL');
    expect(await mediaService.listOrganisationImages(organisation.id)).toHaveLength(1);
  });

  it('does not let somebody outside the organisation touch its profile images', async () => {
    const { organisation, member } = await scene('Closed');
    const outsider = await ctx.factory.volunteer(unique('image-outsider'));
    const uploaded = await mediaService.upload(member.id, await pngFile('theirs'));
    const attached = await mediaService.attachToOrganisation(member.id, organisation.id, {
      mediaId: uploaded.id,
      caption: null,
      sortOrder: 0,
    });
    const outsiderUpload = await mediaService.upload(outsider.id, await pngFile('mine'));
    await expect(
      mediaService.attachToOrganisation(outsider.id, organisation.id, {
        mediaId: outsiderUpload.id,
        caption: 'Not mine to add',
        sortOrder: 0,
      }),
    ).rejects.toBeInstanceOf(ApiException);
    await expect(mediaService.detachFromOrganisation(outsider.id, organisation.id, attached.id)).rejects.toBeInstanceOf(
      ApiException,
    );
    // The refusals must have prevented the changes, not merely reported them.
    expect(await mediaService.listOrganisationImages(organisation.id)).toHaveLength(1);
  });

  it('does not add the same image to one profile twice', async () => {
    const { organisation, member } = await scene('Duplicate');
    const uploaded = await mediaService.upload(member.id, await pngFile('once'));
    await mediaService.attachToOrganisation(member.id, organisation.id, { mediaId: uploaded.id, caption: null, sortOrder: 0 });
    await expect(
      mediaService.attachToOrganisation(member.id, organisation.id, { mediaId: uploaded.id, caption: null, sortOrder: 1 }),
    ).rejects.toThrow(/already/);
  });

  it('lets a member take an image off the profile again', async () => {
    const { organisation, member } = await scene('Removable');
    const uploaded = await mediaService.upload(member.id, await pngFile('temporary'));
    const attached = await mediaService.attachToOrganisation(member.id, organisation.id, {
      mediaId: uploaded.id,
      caption: null,
      sortOrder: 0,
    });
    await mediaService.detachFromOrganisation(member.id, organisation.id, attached.id);
    expect(await mediaService.listOrganisationImages(organisation.id)).toHaveLength(0);
  });
});
