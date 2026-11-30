import { beforeEach, describe, expect, it } from 'vitest';
import { insert } from '../../src/db/db.js';
import type { AppUserRow } from '../../src/domain/rows.js';
import { truncate, useTestApp } from '../support/testApp.js';

describe('notifications', () => {
  const ctx = useTestApp();

  beforeEach(async () => {
    await truncate('notification', 'app_user');
  });

  async function notify(user: AppUserRow, title: string): Promise<string> {
    const row = (await insert('notification', {
      userId: user.id,
      type: 'BOOKING_ACCEPTED',
      title,
      body: 'Details',
    })) as unknown as { id: string };
    return row.id;
  }

  it('scopes list, mark one read, mark all read and delete to the owner', async () => {
    const owner = await ctx.factory.volunteer('owner@example.com');
    await ctx.factory.volunteer('stranger@example.com');
    const first = await notify(owner, 'First');
    const second = await notify(owner, 'Second');
    const ownerSession = await ctx.signIn('owner@example.com');
    const strangerSession = await ctx.signIn('stranger@example.com');

    const listed = await ownerSession.get('/api/notifications');
    expect(listed.status).toBe(200);
    expect(listed.body.totalItems).toBe(2);
    expect((await ownerSession.get('/api/notifications/unread-count')).body.count).toBe(2);

    // A stranger cannot act on someone else's notification.
    expect((await strangerSession.post(`/api/notifications/${first}/read`)).status).toBe(403);
    expect((await strangerSession.delete(`/api/notifications/${first}`)).status).toBe(403);

    expect((await ownerSession.post(`/api/notifications/${first}/read`)).status).toBe(204);
    expect((await ownerSession.get('/api/notifications/unread-count')).body.count).toBe(1);

    expect((await ownerSession.post('/api/notifications/read-all')).status).toBe(204);
    expect((await ownerSession.get('/api/notifications/unread-count')).body.count).toBe(0);

    expect((await ownerSession.delete(`/api/notifications/${second}`)).status).toBe(204);
    expect((await ownerSession.get('/api/notifications')).body.totalItems).toBe(1);
  });
});
