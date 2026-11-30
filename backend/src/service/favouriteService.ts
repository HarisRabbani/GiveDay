import { exists, findById, insert, isUniqueViolation, query, withoutTransaction } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { OpportunityRow, OrganisationRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { toOrganisationSummaryDto, toPublicOrganisationResponse } from '../mapper/organisationMapper.js';
import { primaryImageMediaId } from '../mapper/bookingMapper.js';
import { ApiException } from '../support/apiException.js';

/**
 * Favourited opportunities and organisations. Adding is deliberately idempotent: a repeat
 * request for something already favourited is not an error, it just confirms the state the
 * caller already wanted.
 */

export async function addOpportunity(userId: string, opportunityId: string): Promise<void> {
  if (await exists('select 1 from favourite_opportunity where user_id = $1 and opportunity_id = $2', [userId, opportunityId])) {
    return;
  }
  if (!(await findById('opportunity', opportunityId))) {
    throw ApiException.notFound('Opportunity');
  }
  await withoutTransaction(async () => {
    try {
      await insert('favourite_opportunity', { userId, opportunityId });
    } catch (error) {
      // A concurrent request created the same row first; either way it now exists.
      if (!isUniqueViolation(error, 'ux_favourite_opportunity')) throw error;
    }
  });
}

export async function removeOpportunity(userId: string, opportunityId: string): Promise<void> {
  await query('delete from favourite_opportunity where user_id = $1 and opportunity_id = $2', [userId, opportunityId]);
}

export async function listOpportunities(userId: string, paging: Paging) {
  const page = await pagedQuery<{ opportunityId: string; createdAt: Date }>(
    'select opportunity_id, created_at, id from favourite_opportunity where user_id = $1',
    [userId],
    'created_at desc, id desc',
    paging,
  );
  return mapPage(page, async (favourite) => {
    const opportunity = (await findById<OpportunityRow>('opportunity', favourite.opportunityId))!;
    const organisation = (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
    return {
      opportunityId: opportunity.id,
      title: opportunity.title,
      summary: opportunity.summary,
      organisation: toOrganisationSummaryDto(organisation),
      primaryImageMediaId: await primaryImageMediaId(opportunity.id),
      city: opportunity.city,
      postcode: opportunity.postcode,
      remote: opportunity.remote,
      ratingAverage: opportunity.ratingAverage,
      ratingCount: opportunity.ratingCount,
      favouritedAt: favourite.createdAt,
    };
  });
}

export async function addOrganisation(userId: string, organisationId: string): Promise<void> {
  if (
    await exists('select 1 from favourite_organisation where user_id = $1 and organisation_id = $2', [
      userId,
      organisationId,
    ])
  ) {
    return;
  }
  if (!(await findById('organisation', organisationId))) {
    throw ApiException.notFound('Organisation');
  }
  await withoutTransaction(async () => {
    try {
      await insert('favourite_organisation', { userId, organisationId });
    } catch (error) {
      if (!isUniqueViolation(error, 'ux_favourite_organisation')) throw error;
    }
  });
}

export async function removeOrganisation(userId: string, organisationId: string): Promise<void> {
  await query('delete from favourite_organisation where user_id = $1 and organisation_id = $2', [
    userId,
    organisationId,
  ]);
}

export async function listOrganisations(userId: string, paging: Paging) {
  const page = await pagedQuery<OrganisationRow & { favouritedAt: Date }>(
    `select o.*, f.created_at as favourited_at from favourite_organisation f join organisation o on o.id = f.organisation_id
      where f.user_id = $1`,
    [userId],
    'f.created_at desc, f.id desc',
    paging,
  );
  return mapPage(page, (row) => ({ organisation: toPublicOrganisationResponse(row), favouritedAt: row.favouritedAt }));
}

