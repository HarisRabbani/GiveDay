import { query, queryOne } from '../db/db.js';
import type { ActivityTypeRow, CauseTypeRow, PhysicalLevelRow, ReportReasonRow } from '../domain/rows.js';
import { ApiException } from '../support/apiException.js';

/**
 * The database-driven reference values: activity types, causes, physical levels and report
 * reasons. These rows are delivered by migration and never change at runtime, so the
 * combined list is cached after the first read. Lookups used when saving resolve ids
 * against the database so that an unknown id is rejected rather than silently ignored.
 */

export interface ActivityTypeDto {
  id: string;
  code: string;
  label: string;
  description: string | null;
}
export type CauseTypeDto = ActivityTypeDto;

export interface PhysicalLevelDto {
  code: string;
  label: string;
  description: string | null;
}

export interface ReportReasonDto {
  code: string;
  label: string;
  description: string | null;
}

export interface ReferenceDataResponse {
  activityTypes: ActivityTypeDto[];
  causeTypes: CauseTypeDto[];
  physicalLevels: PhysicalLevelDto[];
  reportReasons: ReportReasonDto[];
}

let cached: ReferenceDataResponse | undefined;

export function typeToDto(type: ActivityTypeRow | CauseTypeRow): ActivityTypeDto {
  return { id: type.id, code: type.code, label: type.label, description: type.description };
}

export function physicalLevelToDto(level: PhysicalLevelRow): PhysicalLevelDto {
  return { code: level.code, label: level.label, description: level.description };
}

export function reportReasonToDto(reason: ReportReasonRow): ReportReasonDto {
  return { code: reason.code, label: reason.label, description: reason.description };
}

export async function all(): Promise<ReferenceDataResponse> {
  if (!cached) {
    cached = {
      activityTypes: await activityTypes(),
      causeTypes: await causeTypes(),
      physicalLevels: await physicalLevels(),
      reportReasons: await reportReasons(),
    };
  }
  return cached;
}

export async function activityTypes(): Promise<ActivityTypeDto[]> {
  const rows = await query<ActivityTypeRow>('select * from activity_type where active order by sort_order asc');
  return rows.map(typeToDto);
}

export async function causeTypes(): Promise<CauseTypeDto[]> {
  const rows = await query<CauseTypeRow>('select * from cause_type where active order by sort_order asc');
  return rows.map(typeToDto);
}

export async function physicalLevels(): Promise<PhysicalLevelDto[]> {
  const rows = await query<PhysicalLevelRow>('select * from physical_level order by sort_order asc');
  return rows.map(physicalLevelToDto);
}

export async function reportReasons(): Promise<ReportReasonDto[]> {
  const rows = await query<ReportReasonRow>('select * from report_reason where active order by sort_order asc');
  return rows.map(reportReasonToDto);
}

/** Resolves activity type ids, rejecting any that do not exist. */
export async function resolveActivityTypes(ids: string[]): Promise<ActivityTypeRow[]> {
  const distinct = [...new Set(ids)];
  const rows = await query<ActivityTypeRow>('select * from activity_type where id = any($1::uuid[])', [distinct]);
  if (rows.length !== distinct.length) {
    throw ApiException.badRequest(
      'reference.unknown_activity_type',
      'One or more selected activity types do not exist',
    );
  }
  return rows;
}

export async function resolveCauseTypes(ids: string[]): Promise<CauseTypeRow[]> {
  const distinct = [...new Set(ids)];
  const rows = await query<CauseTypeRow>('select * from cause_type where id = any($1::uuid[])', [distinct]);
  if (rows.length !== distinct.length) {
    throw ApiException.badRequest('reference.unknown_cause_type', 'One or more selected causes do not exist');
  }
  return rows;
}

export async function resolvePhysicalLevel(code: string): Promise<PhysicalLevelRow> {
  const row = await queryOne<PhysicalLevelRow>('select * from physical_level where code = $1', [code]);
  if (!row) {
    throw ApiException.badRequest(
      'reference.unknown_physical_level',
      'That physical activity level does not exist',
    );
  }
  return row;
}

export async function resolveReportReason(code: string): Promise<ReportReasonRow> {
  const row = await queryOne<ReportReasonRow>('select * from report_reason where code = $1', [code]);
  if (!row) {
    throw ApiException.badRequest('reference.unknown_report_reason', 'That report reason does not exist');
  }
  return row;
}

export async function physicalLevelDto(code: string | null): Promise<PhysicalLevelDto | null> {
  if (code === null) {
    return null;
  }
  const row = await queryOne<PhysicalLevelRow>('select * from physical_level where code = $1', [code]);
  return row ? physicalLevelToDto(row) : null;
}

/** Activity types linked to each owner through a join table. */
export async function linkedActivityTypes(
  table: string,
  ownerColumn: string,
  ownerIds: string[],
): Promise<Map<string, ActivityTypeDto[]>> {
  return linkedTypes(table, ownerColumn, 'activity_type_id', 'activity_type', ownerIds);
}

/** Causes linked to each owner through a join table. */
export async function linkedCauseTypes(
  table: string,
  ownerColumn: string,
  ownerIds: string[],
): Promise<Map<string, CauseTypeDto[]>> {
  return linkedTypes(table, ownerColumn, 'cause_type_id', 'cause_type', ownerIds);
}

async function linkedTypes(
  table: string,
  ownerColumn: string,
  typeColumn: string,
  typeTable: string,
  ownerIds: string[],
): Promise<Map<string, ActivityTypeDto[]>> {
  const result = new Map<string, ActivityTypeDto[]>();
  for (const id of ownerIds) {
    result.set(id, []);
  }
  if (ownerIds.length === 0) {
    return result;
  }
  const rows = await query<ActivityTypeRow & { ownerId: string }>(
    `select l.${ownerColumn} as owner_id, t.* from ${table} l join ${typeTable} t on t.id = l.${typeColumn}
      where l.${ownerColumn} = any($1::uuid[]) order by t.sort_order, t.label`,
    [ownerIds],
  );
  for (const row of rows) {
    result.get(row.ownerId)?.push(typeToDto(row));
  }
  return result;
}

/** Replaces the rows of a link table for one owner. */
export async function replaceLinks(
  table: string,
  ownerColumn: string,
  typeColumn: string,
  ownerId: string,
  typeIds: string[],
): Promise<void> {
  await query(`delete from ${table} where ${ownerColumn} = $1`, [ownerId]);
  for (const typeId of new Set(typeIds)) {
    await query(`insert into ${table} (${ownerColumn}, ${typeColumn}) values ($1, $2)`, [ownerId, typeId]);
  }
}

/** Forgets the cached lists (tests only). */
export function clearCache(): void {
  cached = undefined;
}
