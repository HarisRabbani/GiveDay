import { describe, expect, it } from 'vitest';
import { scalar } from '../../src/db/db.js';
import { seedDemoDataIfRequested } from '../../src/seed/demoDataSeeder.js';
import { useTestApp } from '../support/testApp.js';

describe('demo data seed integration', () => {
  const ctx = useTestApp();

  it('seeds the documented demonstration volumes and is idempotent', async () => {
    ctx.reconfigure({ CREATE_WITH_DUMMY_DATA: 'true' });
    const before = {
      users: await scalar('select count(*) from app_user'),
      organisations: await scalar('select count(*) from organisation'),
      opportunities: await scalar('select count(*) from opportunity'),
      bookings: await scalar('select count(*) from booking'),
    };
    await seedDemoDataIfRequested();
    const initial = {
      users: await scalar('select count(*) from app_user'),
      organisations: await scalar('select count(*) from organisation'),
      opportunities: await scalar('select count(*) from opportunity'),
      bookings: await scalar('select count(*) from booking'),
    };
    expect({
      users: initial.users - before.users,
      organisations: initial.organisations - before.organisations,
      opportunities: initial.opportunities - before.opportunities,
      bookings: initial.bookings - before.bookings,
    }).toEqual({ users: 94, organisations: 25, opportunities: 78, bookings: 138 });

    await seedDemoDataIfRequested();
    expect(await scalar('select count(*) from app_user')).toBe(initial.users);
    expect(await scalar('select count(*) from organisation')).toBe(initial.organisations);
    expect(await scalar('select count(*) from opportunity')).toBe(initial.opportunities);
    expect(await scalar('select count(*) from booking')).toBe(initial.bookings);
  });
});
