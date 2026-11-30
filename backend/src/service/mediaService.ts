import { config } from '../config.js';
import { findById, insert, query, queryOne, remove, scalar, transaction } from '../db/db.js';
import type { MediaModerationStatus } from '../domain/enums.js';
import type { MediaAssetRow, OpportunityImageRow, OpportunityRow, OrganisationImageRow } from '../domain/rows.js';
import type { UploadedFile } from '../http/multipart.js';
import { toOrganisationImageResponse } from '../mapper/organisationMapper.js';
import { findPrincipal, isPlatformAdmin } from '../security/currentUser.js';
import { processImage } from '../storage/imageProcessor.js';
import { mediaStorage } from '../storage/localMediaStorage.js';
import { ApiException } from '../support/apiException.js';
import * as access from './organisationAccess.js';
import { requireOrganisation } from './organisationService.js';

/**
 * Uploading, serving and attaching images.
 *
 * Uploads are validated by content rather than filename, re-encoded to strip metadata, and
 * held as PENDING_APPROVAL until an administrator approves them. Serving is gated on that
 * approval for everyone except the uploader, the owning organisation and platform
 * administrators.
 */

/**
 * The thumbnail is stored beside the full image under the same random key with a suffix
 * inserted before the extension, so no extra column is needed to find it.
 */
const THUMBNAIL_SUFFIX = '-thumb';

export function thumbnailKey(storageKey: string): string {
  const dot = storageKey.lastIndexOf('.');
  if (dot < 0) {
    return storageKey + THUMBNAIL_SUFFIX;
  }
  return storageKey.slice(0, dot) + THUMBNAIL_SUFFIX + storageKey.slice(dot);
}

export function toMediaResponse(asset: MediaAssetRow) {
  return {
    id: asset.id,
    contentType: asset.contentType,
    sizeBytes: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
    moderationStatus: asset.moderationStatus,
    url: `/api/media/${asset.id}/file`,
    thumbnailUrl: `/api/media/${asset.id}/thumbnail`,
    createdAt: asset.createdAt,
  };
}

export type OpportunityImageWithStatus = OpportunityImageRow & { moderationStatus: MediaModerationStatus };

export function toOpportunityImageResponse(image: OpportunityImageWithStatus) {
  return {
    id: image.id,
    mediaId: image.mediaId,
    caption: image.caption,
    sortOrder: image.sortOrder,
    primaryImage: image.primaryImage,
    moderationStatus: image.moderationStatus,
  };
}

/** Kept only for display; never used as a path. Anything path-like is stripped. */
function safeOriginalName(name: string | null): string | null {
  if (name === null || name.trim() === '') {
    return null;
  }
  const stripped = name.replace(/[\\/]/g, '_');
  return stripped.length > 255 ? stripped.slice(0, 255) : stripped;
}

export async function upload(userId: string, file: UploadedFile | null) {
  if (file === null || file.content.length === 0) {
    throw ApiException.badRequest('media.empty', 'Choose a file to upload');
  }
  const processed = await processImage(file.content);
  return transaction(async () => {
    // The full image gets a generated key; the thumbnail is written beside it under a key
    // derived from that one, so it can be found again without an extra column.
    const storage = mediaStorage();
    const key = await storage.store(processed.content, processed.extension);
    await storage.storeAt(thumbnailKey(key), processed.thumbnail);
    const uploader = await findById('app_user', userId);
    if (!uploader) {
      throw ApiException.notFound('Account');
    }
    const asset = await insert<MediaAssetRow>('media_asset', {
      storageKey: key,
      originalFilename: safeOriginalName(file.originalFilename),
      contentType: processed.contentType,
      sizeBytes: processed.content.length,
      width: processed.width,
      height: processed.height,
      moderationStatus: 'PENDING_APPROVAL',
      uploadedBy: userId,
    } as MediaAssetRow);
    return toMediaResponse(asset);
  });
}

export interface StoredImage {
  content: Buffer;
  contentType: string;
  sizeBytes: number;
}

export async function read(mediaId: string, thumbnail: boolean): Promise<StoredImage> {
  const asset = await findById<MediaAssetRow>('media_asset', mediaId);
  if (!asset) {
    throw ApiException.notFound('Image');
  }
  if (asset.moderationStatus !== 'APPROVED' && !(await mayPreview(asset))) {
    // Pending or rejected media is invisible to everyone else.
    throw ApiException.notFound('Image');
  }
  const storage = mediaStorage();
  const key = thumbnail ? thumbnailKey(asset.storageKey) : asset.storageKey;
  // A missing thumbnail falls back to the full image rather than 404ing.
  const content = (await storage.read(key)) ?? (thumbnail ? await storage.read(asset.storageKey) : undefined);
  if (!content) {
    throw ApiException.notFound('Image');
  }
  return { content, contentType: asset.contentType, sizeBytes: content.length };
}

export async function deleteMedia(_userId: string, mediaId: string): Promise<void> {
  await transaction(async () => {
    const asset = await findById<MediaAssetRow>('media_asset', mediaId);
    if (!asset) {
      throw ApiException.notFound('Image');
    }
    if (!(await mayPreview(asset))) {
      throw ApiException.forbidden('You cannot delete this image');
    }
    const storage = mediaStorage();
    await storage.delete(thumbnailKey(asset.storageKey));
    await storage.delete(asset.storageKey);
    await remove('media_asset', asset.id);
  });
}

// ------------------------------------------------------------------ opportunity images

async function opportunityImages(opportunityId: string): Promise<OpportunityImageWithStatus[]> {
  return query<OpportunityImageWithStatus>(
    `select i.*, m.moderation_status from opportunity_image i join media_asset m on m.id = i.media_id
      where i.opportunity_id = $1 order by i.sort_order asc, i.created_at, i.id`,
    [opportunityId],
  );
}

export async function listOpportunityImages(opportunityId: string) {
  return (await opportunityImages(opportunityId)).map(toOpportunityImageResponse);
}

export async function attachToOpportunity(
  userId: string,
  opportunityId: string,
  request: { mediaId: string | null; caption: string | null; primaryImage: boolean },
) {
  return transaction(async () => {
    const opportunity = await findById<OpportunityRow>('opportunity', opportunityId);
    if (!opportunity) {
      throw ApiException.notFound('Opportunity');
    }
    await access.requireMember(userId, opportunity.organisationId);
    const maxImages = config().storage.maxImagesPerEntity;
    const existing = await scalar('select count(*) from opportunity_image where opportunity_id = $1', [opportunityId]);
    if (existing >= maxImages) {
      throw ApiException.conflict('media.too_many', `An opportunity can have at most ${maxImages} images`);
    }
    if (
      await queryOne('select id from opportunity_image where opportunity_id = $1 and media_id = $2', [
        opportunityId,
        request.mediaId,
      ])
    ) {
      throw ApiException.conflict('media.already_attached', 'That image is already attached to this opportunity');
    }
    const asset = await findById<MediaAssetRow>('media_asset', request.mediaId!);
    if (!asset) {
      throw ApiException.notFound('Image');
    }
    const primary = request.primaryImage || existing === 0;
    if (primary) {
      await query('update opportunity_image set primary_image = false where opportunity_id = $1', [opportunityId]);
    }
    const image = await insert<OpportunityImageRow>('opportunity_image', {
      opportunityId,
      mediaId: asset.id,
      caption: request.caption,
      sortOrder: existing,
      primaryImage: primary,
    } as OpportunityImageRow);
    return toOpportunityImageResponse({ ...image, moderationStatus: asset.moderationStatus });
  });
}

async function requireOpportunityImage(opportunityId: string, imageId: string): Promise<OpportunityImageRow> {
  const image = await findById<OpportunityImageRow>('opportunity_image', imageId);
  if (!image || image.opportunityId !== opportunityId) {
    throw ApiException.notFound('Image');
  }
  return image;
}

async function organisationOfOpportunity(opportunityId: string): Promise<string> {
  const row = await queryOne<{ organisationId: string }>('select organisation_id from opportunity where id = $1', [
    opportunityId,
  ]);
  return row!.organisationId;
}

export async function detachFromOpportunity(userId: string, opportunityId: string, imageId: string): Promise<void> {
  await transaction(async () => {
    const image = await requireOpportunityImage(opportunityId, imageId);
    await access.requireMember(userId, await organisationOfOpportunity(image.opportunityId));
    await remove('opportunity_image', image.id);
  });
}

export async function makePrimary(userId: string, opportunityId: string, imageId: string) {
  return transaction(async () => {
    const image = await requireOpportunityImage(opportunityId, imageId);
    await access.requireMember(userId, await organisationOfOpportunity(image.opportunityId));
    await query('update opportunity_image set primary_image = (id = $2) where opportunity_id = $1', [
      opportunityId,
      imageId,
    ]);
    const media = await findById<MediaAssetRow>('media_asset', image.mediaId);
    return toOpportunityImageResponse({ ...image, primaryImage: true, moderationStatus: media!.moderationStatus });
  });
}

// ------------------------------------------------------------------ organisation images

async function organisationImages(
  organisationId: string,
): Promise<(OrganisationImageRow & { moderationStatus: MediaModerationStatus })[]> {
  return query(
    `select i.*, m.moderation_status from organisation_image i join media_asset m on m.id = i.media_id
      where i.organisation_id = $1 order by i.sort_order asc, i.created_at, i.id`,
    [organisationId],
  );
}

export async function listOrganisationImages(organisationId: string) {
  return (await organisationImages(organisationId)).map((image) =>
    toOrganisationImageResponse(image, image.moderationStatus),
  );
}

/**
 * Attaches an already-uploaded image to an organisation's profile. The bytes arrive
 * through `upload`, where the content sniffing, size caps and metadata-stripping re-encode
 * live, so every upload passes the same checks whatever it is eventually attached to; the
 * asset carries its own moderation status, so a new picture reaches the media queue
 * before the public sees it.
 */
export async function attachToOrganisation(
  userId: string,
  organisationId: string,
  request: { mediaId: string | null; caption: string | null; sortOrder: number },
) {
  return transaction(async () => {
    const organisation = await requireOrganisation(organisationId);
    await access.requireMember(userId, organisation.id);
    const maxImages = config().storage.maxImagesPerEntity;
    const existing = (await organisationImages(organisationId)).length;
    if (existing >= maxImages) {
      throw ApiException.conflict('media.too_many', `An organisation can have at most ${maxImages} images`);
    }
    if (
      await queryOne('select id from organisation_image where organisation_id = $1 and media_id = $2', [
        organisationId,
        request.mediaId,
      ])
    ) {
      throw ApiException.conflict('media.already_attached', "That image is already on this organisation's profile");
    }
    const asset = await findById<MediaAssetRow>('media_asset', request.mediaId!);
    if (!asset) {
      throw ApiException.notFound('Image');
    }
    const image = await insert<OrganisationImageRow>('organisation_image', {
      organisationId: organisation.id,
      mediaId: asset.id,
      caption: request.caption,
      sortOrder: existing,
    } as OrganisationImageRow);
    return toOrganisationImageResponse(image, asset.moderationStatus);
  });
}

export async function detachFromOrganisation(userId: string, organisationId: string, imageId: string): Promise<void> {
  await transaction(async () => {
    const image = await queryOne<OrganisationImageRow>(
      'select * from organisation_image where id = $1 and organisation_id = $2',
      [imageId, organisationId],
    );
    if (!image) {
      throw ApiException.notFound('Image');
    }
    await access.requireMember(userId, image.organisationId);
    await remove('organisation_image', image.id);
  });
}

/**
 * Anyone may see approved media. Before approval it is visible only to the person who
 * uploaded it, members of the organisation it belongs to, and platform administrators.
 */
async function mayPreview(asset: MediaAssetRow): Promise<boolean> {
  const viewer = findPrincipal()?.id;
  if (viewer === undefined) {
    return false;
  }
  if (isPlatformAdmin()) {
    return true;
  }
  if (asset.uploadedBy === viewer) {
    return true;
  }
  const owners = await query<{ organisationId: string }>(
    `select o.organisation_id from opportunity_image i join opportunity o on o.id = i.opportunity_id
      where i.media_id = $1`,
    [asset.id],
  );
  for (const owner of owners) {
    if (await access.isMember(viewer, owner.organisationId)) {
      return true;
    }
  }
  return false;
}
