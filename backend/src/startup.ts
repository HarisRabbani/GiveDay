import { createIfNeeded } from './service/bootstrapAdminService.js';
import { seedDemoDataIfRequested } from './seed/demoDataSeeder.js';
import { mediaStorage } from './storage/localMediaStorage.js';

/**
 * Work done once the schema is ready and before the server takes requests: the media
 * store, the bootstrap administrator, then demo data when it was asked for.
 */
export async function runStartupTasks(): Promise<void> {
  mediaStorage();
  await createIfNeeded();
  await seedDemoDataIfRequested();
}
