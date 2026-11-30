import { beforeEach, describe, expect, it } from 'vitest';
import { truncate, useTestApp } from '../support/testApp.js';

describe('user blocks', () => {
  const ctx = useTestApp();

  beforeEach(async () => {
    await truncate('user_block', 'app_user');
  });

  it('blocks, lists and unblocks a user', async () => {
    await ctx.factory.volunteer('blocker@example.com');
    const target = await ctx.factory.volunteer('target@example.com');
    const session = await ctx.signIn('blocker@example.com');

    const created = await session.post('/api/blocks', { userId: target.id });
    expect(created.status).toBe(201);
    expect(created.body.blockedUserId).toBe(target.id);

    const listed = await session.get('/api/blocks');
    expect(listed.status).toBe(200);
    expect(listed.body[0].blockedUserId).toBe(target.id);

    expect((await session.delete(`/api/blocks/${target.id}`)).status).toBe(204);
    const after = await session.get('/api/blocks');
    expect(after.status).toBe(200);
    expect(after.body).toEqual([]);
  });

  it('does not let a user block themselves', async () => {
    const user = await ctx.factory.volunteer('self@example.com');
    const session = await ctx.signIn('self@example.com');
    const response = await session.post('/api/blocks', { userId: user.id });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('block.self');
  });
});
