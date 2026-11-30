import type { RouteRegistry } from '../http/router.js';
import { adminRoutes } from './adminControllers.js';
import { authRoutes } from './authController.js';
import { bookingRoutes } from './bookingController.js';
import { memberRoutes } from './memberControllers.js';
import { opportunityRoutes } from './opportunityController.js';
import { organisationRoutes } from './organisationController.js';
import { referenceRoutes } from './referenceController.js';

/** Every API route the application serves. */
export function registerRoutes(routes: RouteRegistry): void {
  authRoutes(routes);
  referenceRoutes(routes);
  opportunityRoutes(routes);
  bookingRoutes(routes);
  organisationRoutes(routes);
  memberRoutes(routes);
  adminRoutes(routes);
}
