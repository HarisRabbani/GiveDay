import type { RouteRegistry } from '../http/router.js';
import * as referenceData from '../service/referenceDataService.js';

const TAG = 'Reference data';

/** The database-driven reference values the UI needs to render its filters and forms. */
export function referenceRoutes(routes: RouteRegistry): void {
  routes.get('/api/reference/all', { tag: TAG, summary: 'Every reference list in one call' }, () =>
    referenceData.all(),
  );
  routes.get('/api/reference/activity-types', { tag: TAG, summary: 'Activity types' }, () =>
    referenceData.activityTypes(),
  );
  routes.get('/api/reference/cause-types', { tag: TAG, summary: 'Causes' }, () => referenceData.causeTypes());
  routes.get('/api/reference/physical-levels', { tag: TAG, summary: 'Physical activity levels' }, () =>
    referenceData.physicalLevels(),
  );
  routes.get('/api/reference/report-reasons', { tag: TAG, summary: 'Reasons a user can report content' }, () =>
    referenceData.reportReasons(),
  );
}
