import type { Request } from 'express';
import * as accounts from '../admin/adminAccountServices.js';
import * as content from '../admin/adminContentServices.js';
import * as moderationAudit from '../admin/moderationAudit.js';
import { config } from '../config.js';
import {
  ACCOUNT_STATUSES,
  AVAILABILITY_POST_STATUSES,
  MEDIA_MODERATION_STATUSES,
  MODERATION_STATUSES,
  ORGANISATION_STATUSES,
  REPORT_STATUSES,
  REVIEW_STATUSES,
} from '../domain/enums.js';
import { ChangeRoleRequest, ModerationDecisionRequest, ReportStatusUpdateRequest } from '../dto/requests.js';
import * as params from '../http/params.js';
import type { RouteRegistry } from '../http/router.js';

const TAG = 'Admin';

function paging(req: Request) {
  return params.paging(req, config().search.defaultPageSize, config().search.maxPageSize);
}

/** A decision body that may be omitted entirely (`@RequestBody(required = false)`). */
const OPTIONAL = { body: ModerationDecisionRequest, bodyRequired: false } as const;
/** A decision body that must be present, even if its reason is checked separately. */
const REQUIRED = { body: ModerationDecisionRequest } as const;

/** Platform administration: every route here also requires the PLATFORM_ADMIN role. */
export function adminRoutes(routes: RouteRegistry): void {
  routes.get(
    '/api/admin/audit',
    { tag: TAG, summary: 'The moderation audit trail, filterable by entity or administrator', query: ['entityType', 'entityId', 'adminUserId', 'page', 'pageSize'] },
    (ctx) =>
      moderationAudit.search(
        params.str(ctx.req, 'entityType'),
        params.uuid(ctx.req, 'entityId'),
        params.uuid(ctx.req, 'adminUserId'),
        paging(ctx.req),
      ),
  );

  routes.get('/api/admin/overview', { tag: TAG, summary: 'Platform-wide moderation and activity counts' }, () => accounts.overview());

  // ------------------------------------------------------------------ availability posts
  routes.get(
    '/api/admin/availability-posts',
    { tag: TAG, summary: 'Availability post queue, defaulting to those awaiting approval', query: ['status', 'page', 'pageSize'] },
    (ctx) =>
      content.searchAvailabilityPosts(params.enumValue(ctx.req, 'status', AVAILABILITY_POST_STATUSES), paging(ctx.req)),
  );
  routes.get('/api/admin/availability-posts/:id', { tag: TAG, summary: 'Availability post detail for a moderation decision' }, (ctx) =>
    content.getAvailabilityPost(params.pathUuid(ctx.req, 'id')),
  );
  const postDecision = (action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'SUSPEND') => (ctx: { req: Request; userId(): string; body: { reason: string | null } | null }) =>
    content.decideAvailabilityPost(ctx.userId(), params.pathUuid(ctx.req, 'id'), action, ctx.body?.reason ?? null);
  routes.post('/api/admin/availability-posts/:id/approve', { tag: TAG, summary: 'Approve and publish an availability post', ...OPTIONAL }, postDecision('APPROVE'));
  routes.post('/api/admin/availability-posts/:id/reject', { tag: TAG, summary: 'Reject an availability post', ...REQUIRED }, postDecision('REJECT'));
  routes.post('/api/admin/availability-posts/:id/request-changes', { tag: TAG, summary: 'Ask the volunteer to amend the post', ...REQUIRED }, postDecision('REQUEST_CHANGES'));
  routes.post('/api/admin/availability-posts/:id/suspend', { tag: TAG, summary: 'Suspend an availability post', ...REQUIRED }, postDecision('SUSPEND'));

  // ------------------------------------------------------------------ media
  routes.get(
    '/api/admin/media',
    { tag: TAG, summary: 'Media queue, defaulting to images awaiting approval', query: ['status', 'page', 'pageSize'] },
    (ctx) => content.searchMedia(params.enumValue(ctx.req, 'status', MEDIA_MODERATION_STATUSES), paging(ctx.req)),
  );
  routes.post('/api/admin/media/:id/approve', { tag: TAG, summary: 'Approve an uploaded image', ...OPTIONAL }, (ctx) =>
    content.decideMedia(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'APPROVE', ctx.body?.reason ?? null),
  );
  routes.post('/api/admin/media/:id/reject', { tag: TAG, summary: 'Reject an uploaded image', ...REQUIRED }, (ctx) =>
    content.decideMedia(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'REJECT', ctx.body!.reason),
  );

  // ------------------------------------------------------------------ opportunities
  routes.get(
    '/api/admin/opportunities',
    { tag: TAG, summary: 'Opportunity queue, defaulting to those awaiting approval', query: ['status', 'q', 'page', 'pageSize'] },
    (ctx) =>
      content.searchOpportunities(params.enumValue(ctx.req, 'status', MODERATION_STATUSES), params.str(ctx.req, 'q'), paging(ctx.req)),
  );
  routes.get('/api/admin/opportunities/:id', { tag: TAG, summary: 'Opportunity detail for a moderation decision' }, (ctx) =>
    content.getOpportunity(params.pathUuid(ctx.req, 'id')),
  );
  const opportunityDecision =
    (action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'SUSPEND' | 'ARCHIVE' | 'RESTORE') =>
    (ctx: { req: Request; userId(): string; body: { reason: string | null } | null }) =>
      content.decideOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'), action, ctx.body?.reason ?? null);
  routes.post('/api/admin/opportunities/:id/approve', { tag: TAG, summary: 'Approve and publish an opportunity', ...OPTIONAL }, opportunityDecision('APPROVE'));
  routes.post('/api/admin/opportunities/:id/reject', { tag: TAG, summary: 'Reject an opportunity', ...REQUIRED }, opportunityDecision('REJECT'));
  routes.post('/api/admin/opportunities/:id/request-changes', { tag: TAG, summary: 'Ask the organisation to amend the opportunity', ...REQUIRED }, opportunityDecision('REQUEST_CHANGES'));
  routes.post('/api/admin/opportunities/:id/suspend', { tag: TAG, summary: 'Suspend an opportunity', ...REQUIRED }, opportunityDecision('SUSPEND'));
  routes.post('/api/admin/opportunities/:id/archive', { tag: TAG, summary: 'Archive an opportunity', ...OPTIONAL }, opportunityDecision('ARCHIVE'));
  routes.post('/api/admin/opportunities/:id/restore', { tag: TAG, summary: 'Restore a suspended or archived opportunity', ...OPTIONAL }, opportunityDecision('RESTORE'));

  // ------------------------------------------------------------------ organisations
  routes.get(
    '/api/admin/organisations',
    { tag: TAG, summary: 'Organisation queue, defaulting to those awaiting verification', query: ['status', 'q', 'page', 'pageSize'] },
    (ctx) =>
      accounts.searchOrganisations(params.enumValue(ctx.req, 'status', ORGANISATION_STATUSES), params.str(ctx.req, 'q'), paging(ctx.req)),
  );
  routes.get('/api/admin/organisations/:id', { tag: TAG, summary: 'Organisation detail for a moderation decision' }, (ctx) =>
    accounts.getOrganisation(params.pathUuid(ctx.req, 'id')),
  );
  const organisationDecision =
    (action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'SUSPEND' | 'RESTORE') =>
    (ctx: { req: Request; userId(): string; body: { reason: string | null } | null }) =>
      accounts.organisationDecision(ctx.userId(), params.pathUuid(ctx.req, 'id'), action, ctx.body?.reason ?? null);
  routes.post('/api/admin/organisations/:id/approve', { tag: TAG, summary: 'Verify an organisation', ...OPTIONAL }, organisationDecision('APPROVE'));
  routes.post('/api/admin/organisations/:id/reject', { tag: TAG, summary: "Reject an organisation's verification application", ...REQUIRED }, organisationDecision('REJECT'));
  routes.post('/api/admin/organisations/:id/request-changes', { tag: TAG, summary: 'Ask the organisation to amend its application', ...REQUIRED }, organisationDecision('REQUEST_CHANGES'));
  routes.post('/api/admin/organisations/:id/suspend', { tag: TAG, summary: 'Suspend an organisation and its approved opportunities', ...REQUIRED }, organisationDecision('SUSPEND'));
  routes.post('/api/admin/organisations/:id/restore', { tag: TAG, summary: 'Restore a suspended organisation and its opportunities', ...OPTIONAL }, organisationDecision('RESTORE'));

  // ------------------------------------------------------------------ reports
  routes.get(
    '/api/admin/reports',
    { tag: TAG, summary: 'Report queue, defaulting to open and investigating reports', query: ['status', 'page', 'pageSize'] },
    (ctx) => content.searchReports(params.enumValue(ctx.req, 'status', REPORT_STATUSES), paging(ctx.req)),
  );
  routes.get('/api/admin/reports/:id', { tag: TAG, summary: 'Report detail, with a summary of the reported content' }, (ctx) =>
    content.getReport(params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/admin/reports/:id/status', { tag: TAG, summary: "Update a report's status", body: ReportStatusUpdateRequest }, (ctx) =>
    content.updateReportStatus(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.status!, ctx.body!.adminNotes),
  );

  // ------------------------------------------------------------------ reviews
  routes.get(
    '/api/admin/reviews',
    { tag: TAG, summary: 'Review queue, optionally filtered by status and to reported reviews only', query: ['status', 'reportedOnly', 'page', 'pageSize'] },
    (ctx) =>
      content.searchReviews(
        params.enumValue(ctx.req, 'status', REVIEW_STATUSES),
        params.boolOr(ctx.req, 'reportedOnly', false),
        paging(ctx.req),
      ),
  );
  routes.post('/api/admin/reviews/:id/suspend', { tag: TAG, summary: 'Suspend a review', ...REQUIRED }, (ctx) =>
    content.decideReview(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'SUSPEND', 'SUSPENDED', ctx.body!.reason),
  );
  routes.post('/api/admin/reviews/:id/restore', { tag: TAG, summary: 'Restore a suspended review', ...OPTIONAL }, (ctx) =>
    content.decideReview(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'RESTORE', 'PUBLISHED', ctx.body?.reason ?? null),
  );
  routes.post('/api/admin/reviews/:id/remove', { tag: TAG, summary: 'Permanently remove a review', ...REQUIRED }, (ctx) =>
    content.decideReview(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'ARCHIVE', 'REMOVED', ctx.body!.reason),
  );

  // ------------------------------------------------------------------ users
  routes.get(
    '/api/admin/users',
    { tag: TAG, summary: 'Search accounts by email or display name', query: ['q', 'status', 'page', 'pageSize'] },
    (ctx) => accounts.searchUsers(params.str(ctx.req, 'q'), params.enumValue(ctx.req, 'status', ACCOUNT_STATUSES), paging(ctx.req)),
  );
  routes.get('/api/admin/users/:id', { tag: TAG, summary: 'Account detail: roles, organisations and activity counts' }, (ctx) =>
    accounts.getUser(params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/admin/users/:id/suspend', { tag: TAG, summary: 'Suspend an account', ...REQUIRED }, (ctx) =>
    accounts.suspendUser(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.reason),
  );
  routes.patch('/api/admin/users/:id/roles', { tag: TAG, summary: 'Grant or revoke a platform role', body: ChangeRoleRequest }, (ctx) =>
    accounts.changeRole(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.role!, ctx.body!.grant!, ctx.body!.reason),
  );
  routes.post('/api/admin/users/:id/reactivate', { tag: TAG, summary: 'Reactivate a suspended account', ...OPTIONAL }, (ctx) =>
    accounts.reactivateUser(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body?.reason ?? null),
  );
}
