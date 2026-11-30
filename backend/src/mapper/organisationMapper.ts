import type { MediaModerationStatus, OrganisationRole } from '../domain/enums.js';
import type { OrganisationImageRow, OrganisationRow } from '../domain/rows.js';

/** Full organisation detail as seen by its own members and platform administrators. */
export function toOrganisationResponse(organisation: OrganisationRow, callerRole: OrganisationRole | null) {
  return {
    id: organisation.id,
    slug: organisation.slug,
    name: organisation.name,
    description: organisation.description,
    website: organisation.website,
    organisationType: organisation.organisationType,
    charityNumber: organisation.charityNumber,
    logoMediaId: organisation.logoMediaId,
    publicEmail: organisation.publicEmail,
    publicTelephone: organisation.publicTelephone,
    showPublicEmail: organisation.showPublicEmail,
    showPublicTelephone: organisation.showPublicTelephone,
    addressLine1: organisation.addressLine1,
    addressLine2: organisation.addressLine2,
    city: organisation.city,
    postcode: organisation.postcode,
    latitude: organisation.latitude,
    longitude: organisation.longitude,
    status: organisation.status,
    verificationNotes: organisation.verificationNotes,
    verificationSubmittedAt: organisation.verificationSubmittedAt,
    verifiedAt: organisation.verifiedAt,
    rejectedAt: organisation.rejectedAt,
    ratingAverage: organisation.ratingAverage,
    ratingCount: organisation.ratingCount,
    callerRole,
    createdAt: organisation.createdAt,
    updatedAt: organisation.updatedAt,
  };
}

/** One row of "my organisations": enough to list and link through, no more. */
export function toOrganisationSummaryResponse(organisation: OrganisationRow, callerRole: OrganisationRole | null) {
  return {
    id: organisation.id,
    slug: organisation.slug,
    name: organisation.name,
    logoMediaId: organisation.logoMediaId,
    status: organisation.status,
    callerRole,
  };
}

export interface OrganisationImageResponse {
  id: string;
  mediaId: string;
  caption: string | null;
  sortOrder: number;
  moderationStatus: MediaModerationStatus;
  createdAt: Date;
}

export function toOrganisationImageResponse(
  image: OrganisationImageRow,
  moderationStatus: MediaModerationStatus,
): OrganisationImageResponse {
  return {
    id: image.id,
    mediaId: image.mediaId,
    caption: image.caption,
    sortOrder: image.sortOrder,
    moderationStatus,
    createdAt: image.createdAt,
  };
}

/**
 * An organisation as a visitor sees it. The email address and telephone number appear
 * only where the organisation has explicitly chosen to publish each of them, so no caller
 * of this function can leak contact details that were never meant to be public.
 * `verified` is explicit: a member previewing their own unapproved profile receives this
 * same shape and must not be shown a badge they have not earned.
 */
export function toPublicOrganisationResponse(
  organisation: OrganisationRow,
  images: OrganisationImageResponse[] = [],
) {
  return {
    id: organisation.id,
    slug: organisation.slug,
    name: organisation.name,
    description: organisation.description,
    website: organisation.website,
    organisationType: organisation.organisationType,
    charityNumber: organisation.charityNumber,
    verified: organisation.status === 'VERIFIED',
    logoMediaId: organisation.logoMediaId,
    images,
    publicEmail: organisation.showPublicEmail ? organisation.publicEmail : null,
    publicTelephone: organisation.showPublicTelephone ? organisation.publicTelephone : null,
    city: organisation.city,
    postcode: organisation.postcode,
    latitude: organisation.latitude,
    longitude: organisation.longitude,
    ratingAverage: organisation.ratingAverage,
    ratingCount: organisation.ratingCount,
  };
}

export type PublicOrganisationResponse = ReturnType<typeof toPublicOrganisationResponse>;

/** Enough about the owning organisation to render an opportunity card or detail header. */
export function toOrganisationSummaryDto(organisation: OrganisationRow) {
  return {
    id: organisation.id,
    name: organisation.name,
    slug: organisation.slug,
    verified: organisation.status === 'VERIFIED',
    logoMediaId: organisation.logoMediaId,
    ratingAverage: organisation.ratingAverage,
    ratingCount: organisation.ratingCount,
  };
}

export type OrganisationSummaryDto = ReturnType<typeof toOrganisationSummaryDto>;
