import { query, scalar } from '../db/db.js';
import type { OpportunitySlotRow } from '../domain/rows.js';
import type { LocalDate } from '../support/time.js';

/**
 * Capacity already consumed on each of the given slots. Only ACCEPTED bookings consume
 * capacity - a REQUESTED booking does not - which is what lets an organisation hold
 * several requests against the same slot and choose.
 */
export async function bookedCapacityBySlotIds(slotIds: string[]): Promise<Map<string, number>> {
  const booked = new Map<string, number>();
  if (slotIds.length === 0) {
    return booked;
  }
  const rows = await query<{ slotId: string; booked: number }>(
    `select slot_id, coalesce(sum(party_size), 0)::int as booked from booking
      where slot_id = any($1::uuid[]) and status = 'ACCEPTED' group by slot_id`,
    [slotIds],
  );
  for (const row of rows) {
    booked.set(row.slotId, row.booked);
  }
  return booked;
}

export async function sumAcceptedPartySize(slotId: string): Promise<number> {
  return scalar(`select coalesce(sum(party_size), 0) from booking where slot_id = $1 and status = 'ACCEPTED'`, [
    slotId,
  ]);
}

/** Open, future slots for an opportunity, soonest first. */
export async function findUpcomingOpen(opportunityId: string, from: LocalDate): Promise<OpportunitySlotRow[]> {
  return query<OpportunitySlotRow>(
    `select * from opportunity_slot where opportunity_id = $1 and status = 'OPEN' and slot_date >= $2
      order by slot_date asc, start_time asc`,
    [opportunityId, from],
  );
}

export async function findByOpportunityInRange(
  opportunityId: string,
  from: LocalDate | null,
  to: LocalDate | null,
): Promise<OpportunitySlotRow[]> {
  return query<OpportunitySlotRow>(
    `select * from opportunity_slot where opportunity_id = $1
        and ($2::date is null or slot_date >= $2::date) and ($3::date is null or slot_date <= $3::date)
      order by slot_date asc, start_time asc`,
    [opportunityId, from, to],
  );
}

/** Loads a slot with a row lock, serialising concurrent decisions on the same slot. */
export async function findByIdForUpdate(slotId: string): Promise<OpportunitySlotRow | undefined> {
  const rows = await query<OpportunitySlotRow>('select * from opportunity_slot where id = $1 for update', [slotId]);
  return rows[0];
}
