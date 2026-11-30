import { exists, findById, insert, isUniqueViolation, remove, transaction, update } from '../db/db.js';
import type { SlotStatus } from '../domain/enums.js';
import type { OpportunityRow, OpportunitySlotRow, OrganisationRow } from '../domain/rows.js';
import type { SlotGenerate, SlotRequest } from '../dto/requests.js';
import { toSlotResponse, type OpportunitySlotResponse } from '../mapper/opportunityMapper.js';
import { findByOpportunityInRange, sumAcceptedPartySize } from '../repository/slotRepository.js';
import { findPrincipal, isPlatformAdmin } from '../security/currentUser.js';
import { ApiException } from '../support/apiException.js';
import { compareTimes, dayOfWeek, daysBetween, isAfter, isBefore, plusDays } from '../support/time.js';
import * as access from './organisationAccess.js';
import { today } from '../support/clock.js';
import { requireOpportunity, toSlotResponses } from './opportunityService.js';

/**
 * Managing the bookable dates of an opportunity.
 *
 * Slots are materialised rows rather than a recurrence rule: the organisation describes a
 * pattern, the backend expands it once, and search then filters on real dates. That keeps
 * date queries simple and indexable, at the cost of a little storage.
 */

/** Guards against a recurrence request that would generate an unreasonable number of rows. */
const MAX_GENERATED_SLOTS = 500;
const MAX_GENERATION_DAYS = 366;

async function isVisible(opportunity: OpportunityRow): Promise<boolean> {
  if (opportunity.moderationStatus !== 'APPROVED') {
    return false;
  }
  const organisation = await findById<OrganisationRow>('organisation', opportunity.organisationId);
  return organisation?.status === 'VERIFIED';
}

async function isPrivileged(opportunity: OpportunityRow): Promise<boolean> {
  const viewer = findPrincipal()?.id;
  return viewer !== undefined && (isPlatformAdmin() || (await access.isMember(viewer, opportunity.organisationId)));
}

async function requireSlot(slotId: string): Promise<OpportunitySlotRow> {
  const slot = await findById<OpportunitySlotRow>('opportunity_slot', slotId);
  if (!slot) {
    throw ApiException.notFound('Slot');
  }
  return slot;
}

async function describe(slots: OpportunitySlotRow[], opportunity: OpportunityRow): Promise<OpportunitySlotResponse[]> {
  return toSlotResponses(slots, () => opportunity.minNoticeDays);
}

export async function listPublic(opportunityId: string, from: string | null, to: string | null) {
  const opportunity = await requireOpportunity(opportunityId);
  if (!(await isVisible(opportunity))) {
    throw ApiException.notFound('Opportunity');
  }
  // Anonymous callers never see dates that have already passed.
  const date = today();
  const effectiveFrom = from === null || isBefore(from, date) ? date : from;
  return describe(await findByOpportunityInRange(opportunityId, effectiveFrom, to), opportunity);
}

export async function listForOrganisation(userId: string, opportunityId: string) {
  const opportunity = await requireOpportunity(opportunityId);
  await access.requireMember(userId, opportunity.organisationId);
  return describe(await findByOpportunityInRange(opportunityId, null, null), opportunity);
}

export async function get(slotId: string) {
  const slot = await requireSlot(slotId);
  const opportunity = await requireOpportunity(slot.opportunityId);
  if (!(await isVisible(opportunity)) && !(await isPrivileged(opportunity))) {
    throw ApiException.notFound('Slot');
  }
  return (await describe([slot], opportunity))[0];
}

function duplicate(): ApiException {
  return ApiException.conflict('slot.duplicate', 'That date and time already exists');
}

async function slotExists(opportunityId: string, date: string, start: string, end: string): Promise<boolean> {
  return exists(
    `select 1 from opportunity_slot where opportunity_id = $1 and slot_date = $2 and start_time = $3 and end_time = $4`,
    [opportunityId, date, start, end],
  );
}

export async function create(userId: string, opportunityId: string, request: SlotRequest) {
  return transaction(async () => {
    const opportunity = await requireOpportunity(opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    validateTimes(request.startTime!, request.endTime!);
    validateCapacity(request.capacity, request.minAttendance);
    if (isBefore(request.date!, today())) {
      throw ApiException.unprocessable('slot.in_past', 'That date has already passed');
    }
    if (await slotExists(opportunityId, request.date!, request.startTime!, request.endTime!)) {
      throw duplicate();
    }
    let slot: OpportunitySlotRow;
    try {
      slot = await insert<OpportunitySlotRow>('opportunity_slot', {
        opportunityId,
        slotDate: request.date!,
        startTime: request.startTime!,
        endTime: request.endTime!,
        capacity: request.capacity,
        minAttendance: request.minAttendance,
        waitlistEnabled: request.waitlistEnabled,
        notes: request.notes,
        status: 'OPEN',
      } as OpportunitySlotRow);
    } catch (error) {
      if (isUniqueViolation(error, 'ux_opportunity_slot')) throw duplicate();
      throw error;
    }
    return toSlotResponse(slot, 0, today(), opportunity.minNoticeDays);
  });
}

/**
 * Expands a recurrence-style request into individual slots. Dates that would duplicate an
 * existing slot are skipped and counted rather than failing the whole request: re-running
 * a generation to extend a season should be harmless.
 */
export async function generate(userId: string, opportunityId: string, request: SlotGenerate) {
  return transaction(async () => {
    const opportunity = await requireOpportunity(opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    validateTimes(request.startTime!, request.endTime!);
    validateCapacity(request.capacity, request.minAttendance);
    if (isBefore(request.endDate!, request.startDate!)) {
      throw ApiException.unprocessable('slot.date_range', 'The end date cannot be before the start date');
    }
    if (daysBetween(request.startDate!, request.endDate!) + 1 > MAX_GENERATION_DAYS) {
      throw ApiException.unprocessable('slot.range_too_long', 'Generate at most a year of dates at a time');
    }
    const weekdays = request.weekdays!;
    if (weekdays.some((day) => day === null || day < 1 || day > 7)) {
      throw ApiException.badRequest('slot.invalid_weekday', 'Weekdays must be between 1 (Monday) and 7 (Sunday)');
    }
    const date = today();
    const pending: string[] = [];
    let skipped = 0;
    for (let day = request.startDate!; !isAfter(day, request.endDate!); day = plusDays(day, 1)) {
      if (!weekdays.includes(dayOfWeek(day))) {
        continue;
      }
      if (isBefore(day, date)) {
        skipped++;
        continue;
      }
      if (await slotExists(opportunityId, day, request.startTime!, request.endTime!)) {
        skipped++;
        continue;
      }
      if (pending.length >= MAX_GENERATED_SLOTS) {
        throw ApiException.unprocessable(
          'slot.too_many',
          `That pattern would create more than ${MAX_GENERATED_SLOTS} dates. Narrow the range and try again.`,
        );
      }
      pending.push(day);
    }
    const created: OpportunitySlotRow[] = [];
    for (const day of pending) {
      created.push(
        await insert<OpportunitySlotRow>('opportunity_slot', {
          opportunityId,
          slotDate: day,
          startTime: request.startTime!,
          endTime: request.endTime!,
          capacity: request.capacity,
          minAttendance: request.minAttendance,
          waitlistEnabled: request.waitlistEnabled,
          notes: request.notes,
          status: 'OPEN',
        } as OpportunitySlotRow),
      );
    }
    return {
      created: created.length,
      skipped,
      slots: created.map((slot) => toSlotResponse(slot, 0, date, opportunity.minNoticeDays)),
    };
  });
}

export async function updateSlot(userId: string, slotId: string, request: SlotRequest) {
  return transaction(async () => {
    const slot = await requireSlot(slotId);
    const opportunity = await requireOpportunity(slot.opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    validateTimes(request.startTime!, request.endTime!);
    validateCapacity(request.capacity, request.minAttendance);
    const booked = await sumAcceptedPartySize(slotId);
    if (request.capacity < booked) {
      throw ApiException.conflict(
        'slot.capacity_below_booked',
        `There are already ${booked} volunteers accepted on this date`,
      );
    }
    Object.assign(slot, {
      slotDate: request.date!,
      startTime: request.startTime!,
      endTime: request.endTime!,
      capacity: request.capacity,
      minAttendance: request.minAttendance,
      waitlistEnabled: request.waitlistEnabled,
      notes: request.notes,
    });
    let saved: OpportunitySlotRow;
    try {
      saved = await update('opportunity_slot', slot);
    } catch (error) {
      if (isUniqueViolation(error, 'ux_opportunity_slot')) throw duplicate();
      throw error;
    }
    return toSlotResponse(saved, booked, today(), opportunity.minNoticeDays);
  });
}

export async function deleteSlot(userId: string, slotId: string): Promise<void> {
  await transaction(async () => {
    const slot = await requireSlot(slotId);
    const opportunity = await requireOpportunity(slot.opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    if ((await sumAcceptedPartySize(slotId)) > 0) {
      throw ApiException.conflict(
        'slot.has_bookings',
        'Volunteers are booked on this date. Cancel it instead of deleting it.',
      );
    }
    await remove('opportunity_slot', slot.id);
  });
}

export async function changeStatus(userId: string, slotId: string, status: SlotStatus) {
  return transaction(async () => {
    const slot = await requireSlot(slotId);
    const opportunity = await requireOpportunity(slot.opportunityId);
    await access.requireMember(userId, opportunity.organisationId);
    slot.status = status;
    const saved = await update('opportunity_slot', slot);
    return toSlotResponse(saved, await sumAcceptedPartySize(slotId), today(), opportunity.minNoticeDays);
  });
}

function validateTimes(start: string, end: string): void {
  if (compareTimes(end, start) <= 0) {
    throw ApiException.unprocessable('slot.time_order', 'The finish time must be after the start time');
  }
}

function validateCapacity(capacity: number, minAttendance: number | null): void {
  if (capacity < 1) {
    throw ApiException.unprocessable('slot.capacity', 'Capacity must be at least one');
  }
  if (minAttendance !== null && minAttendance > capacity) {
    throw ApiException.unprocessable(
      'slot.min_attendance',
      'The minimum attendance cannot be greater than the capacity',
    );
  }
}
