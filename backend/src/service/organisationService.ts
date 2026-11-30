import { findById, insert, query, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { OrganisationType } from '../domain/enums.js';
import type { AppUserRow, OrganisationImageRow, OrganisationRow } from '../domain/rows.js';
import { mapPage, type PageResponse } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import {
  toOrganisationImageResponse,
  toOrganisationResponse,
  toOrganisationSummaryResponse,
  toPublicOrganisationResponse,
  type PublicOrganisationResponse,
} from '../mapper/organisationMapper.js';
import { findPrincipal, isPlatformAdmin } from '../security/currentUser.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import * as access from './organisationAccess.js';
import { generateSlug } from './organisationSlugGenerator.js';

/**
 * Creating, editing and publishing organisations. An organisation begins as a DRAFT owned
 * by whoever created it, and only becomes publicly visible once a platform administrator
 * has verified it.
 */

export interface CreateOrganisationRequest {
  name: string | null;
  description: string | null;
}

export interface UpdateOrganisationRequest {
  name: string | null;
  description: string | null;
  website: string | null;
  organisationType: OrganisationType | null;
  charityNumber: string | null;
  publicEmail: string | null;
  publicTelephone: string | null;
  showPublicEmail: boolean;
  showPublicTelephone: boolean;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
}

export async function requireOrganisation(organisationId: string): Promise<OrganisationRow> {
  const organisation = await findById<OrganisationRow>('organisation', organisationId);
  if (!organisation) {
    throw ApiException.notFound('Organisation');
  }
  return organisation;
}

/** Grants a platform role, if the account does not already hold it. */
export async function grantPlatformRole(userId: string, role: string): Promise<void> {
  await query('insert into user_platform_role (user_id, role) values ($1, $2) on conflict do nothing', [
    userId,
    role,
  ]);
}

/**
 * Creates a DRAFT organisation and makes the caller its first administrator. The caller
 * also gains the ORGANISATION platform role.
 */
export async function create(userId: string, request: CreateOrganisationRequest) {
  return transaction(async () => {
    const creator = await findById<AppUserRow>('app_user', userId);
    if (!creator) {
      throw ApiException.notFound('Account');
    }
    const organisation = await insert<OrganisationRow>('organisation', {
      name: request.name!.trim(),
      slug: await generateSlug(request.name!),
      description: request.description,
      // The remaining profile fields are supplied through update before the organisation
      // is submitted for verification.
      status: 'DRAFT',
      createdBy: creator.id,
    } as OrganisationRow);
    await insert('organisation_member', {
      organisationId: organisation.id,
      userId: creator.id,
      orgRole: 'ADMIN',
      status: 'ACTIVE',
    });
    await grantPlatformRole(creator.id, 'ORGANISATION');
    return toOrganisationResponse(organisation, 'ADMIN');
  });
}

export async function updateOrganisation(userId: string, organisationId: string, request: UpdateOrganisationRequest) {
  return transaction(async () => {
    await access.requireAdmin(userId, organisationId);
    const organisation = await requireOrganisation(organisationId);
    if (organisation.status === 'SUSPENDED') {
      throw ApiException.conflict('organisation.suspended', 'This organisation is suspended and cannot be edited');
    }
    Object.assign(organisation, {
      name: request.name!.trim(),
      description: request.description,
      website: request.website,
      organisationType: request.organisationType!,
      charityNumber: request.charityNumber,
      publicEmail: request.publicEmail,
      publicTelephone: request.publicTelephone,
      showPublicEmail: request.showPublicEmail,
      showPublicTelephone: request.showPublicTelephone,
      addressLine1: request.addressLine1,
      addressLine2: request.addressLine2,
      city: request.city,
      postcode: request.postcode,
      latitude: request.latitude,
      longitude: request.longitude,
    });
    const saved = await update('organisation', organisation);
    return toOrganisationResponse(saved, (await access.roleOf(userId, organisationId)) ?? null);
  });
}

/**
 * Submits the organisation for verification, checking up front that an administrator
 * will actually have enough to make a decision rather than letting an empty application
 * sit in the queue.
 */
export async function submitForVerification(userId: string, organisationId: string) {
  return transaction(async () => {
    await access.requireAdmin(userId, organisationId);
    const organisation = await requireOrganisation(organisationId);
    if (organisation.status !== 'DRAFT' && organisation.status !== 'CHANGES_REQUESTED') {
      throw ApiException.conflict(
        'organisation.not_submittable',
        'This organisation cannot be submitted from its current status',
      );
    }
    if (!isPresent(organisation.description)) {
      throw ApiException.unprocessable(
        'organisation.incomplete',
        'Add a description before submitting for verification',
      );
    }
    if (!isPresent(organisation.publicEmail) && !isPresent(organisation.publicTelephone) && !isPresent(organisation.website)) {
      throw ApiException.unprocessable(
        'organisation.incomplete',
        'Add an email address, telephone number or website before submitting for verification',
      );
    }
    if (!isPresent(organisation.city) && !isPresent(organisation.postcode)) {
      throw ApiException.unprocessable(
        'organisation.incomplete',
        'Add a town or postcode before submitting for verification',
      );
    }
    organisation.status = 'PENDING_VERIFICATION';
    organisation.verificationSubmittedAt = now();
    const saved = await update('organisation', organisation);
    return toOrganisationResponse(saved, 'ADMIN');
  });
}

export async function get(userId: string, organisationId: string) {
  await access.requireMember(userId, organisationId);
  const organisation = await requireOrganisation(organisationId);
  return toOrganisationResponse(organisation, (await access.roleOf(userId, organisationId)) ?? null);
}

/**
 * The public profile. Only verified organisations are visible to outsiders; a member of
 * the organisation may always see their own, whatever its status.
 */
export async function getPublic(organisationId: string): Promise<PublicOrganisationResponse> {
  return withGallery(await requirePubliclyVisible(await requireOrganisation(organisationId)));
}

export async function getPublicBySlug(slug: string): Promise<PublicOrganisationResponse> {
  const organisation = await queryOne<OrganisationRow>('select * from organisation where slug = $1', [slug]);
  if (!organisation) {
    throw ApiException.notFound('Organisation');
  }
  return withGallery(await requirePubliclyVisible(organisation));
}

/** The public view with its gallery. Only APPROVED media, so nothing awaiting moderation shows. */
async function withGallery(organisation: OrganisationRow): Promise<PublicOrganisationResponse> {
  const images = await query<OrganisationImageRow & { moderationStatus: 'APPROVED' }>(
    `select i.*, m.moderation_status from organisation_image i join media_asset m on m.id = i.media_id
      where i.organisation_id = $1 and m.moderation_status = 'APPROVED' order by i.sort_order asc, i.created_at, i.id`,
    [organisation.id],
  );
  return toPublicOrganisationResponse(
    organisation,
    images.map((image) => toOrganisationImageResponse(image, image.moderationStatus)),
  );
}

export async function listMine(userId: string) {
  const rows = await query<OrganisationRow & { callerRole: 'ADMIN' | 'MEMBER' }>(
    `select o.*, m.org_role as caller_role from organisation_member m join organisation o on o.id = m.organisation_id
      where m.user_id = $1 and m.status = 'ACTIVE' order by m.created_at, m.id`,
    [userId],
  );
  return rows.map((row) => toOrganisationSummaryResponse(row, row.callerRole));
}

/** The public directory: verified organisations only, optionally filtered by name or town. */
export async function directory(text: string | null, paging: Paging): Promise<PageResponse<PublicOrganisationResponse>> {
  const trimmed = text === null || text.trim() === '' ? null : text.trim();
  const page = await pagedQuery<OrganisationRow>(
    `select * from organisation where status = 'VERIFIED'
        and ($1::text is null or lower(name) like '%' || lower($1::text) || '%'
             or lower(city) like '%' || lower($1::text) || '%')`,
    [trimmed],
    'name asc, id asc',
    paging,
  );
  return mapPage(page, (organisation) => toPublicOrganisationResponse(organisation));
}

async function requirePubliclyVisible(organisation: OrganisationRow): Promise<OrganisationRow> {
  if (organisation.status === 'VERIFIED') {
    return organisation;
  }
  // Members and administrators may preview their own unpublished profile. Everyone else
  // is told it does not exist rather than that it exists but is unapproved.
  const viewer = findPrincipal()?.id;
  const privileged = viewer !== undefined && (isPlatformAdmin() || (await access.isMember(viewer, organisation.id)));
  if (!privileged) {
    throw ApiException.notFound('Organisation');
  }
  return organisation;
}

function isPresent(value: string | null): boolean {
  return value !== null && value.trim() !== '';
}
