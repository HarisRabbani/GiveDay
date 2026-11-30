import cron, { type ScheduledTask } from 'node-cron';
import { config } from './config.js';
import { getLogger } from './support/log.js';
import { scheduledJobs } from './jobs.js';

const log = getLogger('Scheduler');

/**
 * The in-process scheduled jobs. Every cron expression is read from configuration (the
 * six-field `second minute hour day month weekday` form), so an operator can retune them
 * without a code change. A run never overlaps the previous run of the same job, and a
 * failing run is logged without stopping the schedule.
 *
 * There is only ever one application instance running these, by design; more than one
 * replica would need a distributed lock here first.
 */

const tasks: ScheduledTask[] = [];

export function startSchedulers(): void {
  for (const job of scheduledJobs(config())) {
    const task = cron.schedule(
      job.cron,
      async () => {
        try {
          await job.run();
        } catch (error) {
          log.error('Scheduled job {} failed', job.name, error);
        }
      },
      { name: job.name, noOverlap: true },
    );
    tasks.push(task);
  }
  log.info('Started {} scheduled jobs', tasks.length);
}

export function stopSchedulers(): void {
  for (const task of tasks.splice(0)) {
    void task.stop();
  }
}
