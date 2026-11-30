import { exists, findById, insert, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { ReportEntityType, ReportStatus } from '../domain/enums.js';
import type { ContentReportRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { ContentReportBody } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import { rateLimiter } from '../security/rateLimiter.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import { resolveReportReason } from './referenceDataService.js';

/**
 * User reports against another piece of content, identified generically by entity type and
 * id, so one mechanism covers organisations, opportunities, availability posts, reviews,
 * messages and users alike.
 */

const ENTITY_TABLES: Record<ReportEntityType, string> = {
  ORGANISATION: 'organisation',
  OPPORTUNITY: 'opportunity',
  AVAILABILITY_POST: 'availability_post',
  REVIEW: 'review',
  MESSAGE: 'message',
  USER: 'app_user',
};

type ReportWithReason = ContentReportRow & { reasonLabel: string };

function toResponse(report: ReportWithReason) {
  return {
    id: report.id,
    entityType: report.entityType,
    entityId: report.entityId,
    reasonCode: report.reasonCode,
    reasonLabel: report.reasonLabel,
    details: report.details,
    status: report.status,
    adminNotes: report.adminNotes,
    handledAt: report.handledAt,
    createdAt: report.createdAt,
  };
}

async function withReason(report: ContentReportRow): Promise<ReportWithReason> {
  const reason = await queryOne<{ label: string }>('select label from report_reason where code = $1', [report.reasonCode]);
  return { ...report, reasonLabel: reason!.label };
}

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

export async function create(userId: string, request: ContentReportBody) {
  return transaction(async () => {
    rateLimiter.checkReport(userId);
    const table = ENTITY_TABLES[request.entityType!];
    if (!(await exists(`select 1 from ${table} where id = $1`, [request.entityId]))) {
      throw ApiException.notFound('The reported content');
    }
    if (
      await exists(
        `select 1 from content_report where reporter_user_id = $1 and entity_type = $2 and entity_id = $3 and status = 'OPEN'`,
        [userId, request.entityType, request.entityId],
      )
    ) {
      throw ApiException.conflict('report.already_open', 'You already have an open report for this');
    }
    if (!(await findById('app_user', userId))) {
      throw ApiException.notFound('Account');
    }
    const reason = await resolveReportReason(request.reasonCode!);
    const report = await insert<ContentReportRow>('content_report', {
      reporterUserId: userId,
      entityType: request.entityType!,
      entityId: request.entityId!,
      reasonCode: reason.code,
      details: blankToNull(request.details),
      status: 'OPEN',
    } as ContentReportRow);
    return toResponse({ ...report, reasonLabel: reason.label });
  });
}

export async function listMine(userId: string, paging: Paging) {
  const page = await pagedQuery<ReportWithReason>(
    `select c.*, r.label as reason_label from content_report c join report_reason r on r.code = c.reason_code
      where c.reporter_user_id = $1`,
    [userId],
    'c.created_at desc, c.id desc',
    paging,
  );
  return mapPage(page, toResponse);
}

/** OPEN -> INVESTIGATING -> ACTIONED | DISMISSED, recording who closed it. */
export async function applyDecision(adminUserId: string, reportId: string, newStatus: ReportStatus, adminNotes: string | null) {
  return transaction(async () => {
    const report = await findById<ContentReportRow>('content_report', reportId);
    if (!report) {
      throw ApiException.notFound('Report');
    }
    report.status = newStatus;
    report.adminNotes = blankToNull(adminNotes);
    if (newStatus === 'ACTIONED' || newStatus === 'DISMISSED') {
      report.handledByUserId = adminUserId;
      report.handledAt = now();
    }
    return toResponse(await withReason(await update('content_report', report)));
  });
}
