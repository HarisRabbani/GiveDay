import type { Request } from 'express';
import { config } from '../config.js';
import { COST_FILTERS, ENVIRONMENT_TYPES, MODERATION_STATUSES, TIMES_OF_DAY } from '../domain/enums.js';
import {
  AttachOpportunityImageRequest,
  OpportunityCreateRequest,
  OpportunityUpdateRequest,
  SlotCreateRequest,
  SlotGenerateRequest,
  SlotUpdateRequest,
} from '../dto/requests.js';
import * as params from '../http/params.js';
import type { RouteRegistry } from '../http/router.js';
import {
  emptyCriteria,
  parseBoundingBox,
  SORT_ORDERS,
  type OpportunitySearchCriteria,
} from '../search/opportunitySearchCriteria.js';
import * as searchService from '../search/opportunitySearchService.js';
import * as mediaService from '../service/mediaService.js';
import * as opportunityService from '../service/opportunityService.js';
import * as slotService from '../service/opportunitySlotService.js';
import { ApiException } from '../support/apiException.js';

const TAG = 'Opportunities';
const SEARCH_TAG = 'Search';

/** Comfortably larger than the United Kingdom, and small enough to stay meaningful. */
const MAX_RADIUS_KM = 1000;

/**
 * Rejects coordinates and radii that cannot describe anywhere. Left unchecked they behave
 * as "matches nothing nearby", which looks identical to a genuine empty result - so a
 * client with a units bug or swapped lat/lng would get a plausible empty page instead of
 * being told what is wrong.
 */
function validateGeo(lat: number | null, lng: number | null, radiusKm: number | null): void {
  if (lat !== null && (lat < -90 || lat > 90)) {
    throw ApiException.badRequest('search.latitude', 'Latitude must be between -90 and 90');
  }
  if (lng !== null && (lng < -180 || lng > 180)) {
    throw ApiException.badRequest('search.longitude', 'Longitude must be between -180 and 180');
  }
  if (radiusKm !== null && (radiusKm < 1 || radiusKm > MAX_RADIUS_KM)) {
    throw ApiException.badRequest('search.radius', `Radius must be between 1 and ${MAX_RADIUS_KM} km`);
  }
}

/** Normalises the query string into the criteria the search engine consumes. */
function criteriaFrom(req: Request, mapOnly: boolean): OpportunitySearchCriteria {
  const lat = params.decimal(req, 'lat');
  const lng = params.decimal(req, 'lng');
  const radiusKm = params.int(req, 'radiusKm');
  const date = mapOnly ? null : params.date(req, 'date');
  const dateFrom = params.date(req, 'dateFrom');
  const dateTo = params.date(req, 'dateTo');
  const beforeDate = mapOnly ? null : params.date(req, 'beforeDate');
  const criteria = emptyCriteria({
    textQuery: params.str(req, 'q'),
    location: params.str(req, 'location'),
    latitude: lat,
    longitude: lng,
    radiusKm,
    remote: params.bool(req, 'remote'),
    timesOfDay: params.toSet(params.enumList(req, 'timeOfDay', TIMES_OF_DAY)),
    groupSize: params.int(req, 'groupSize'),
    activityTypeIds: params.toSet(params.uuidList(req, 'activityTypeIds')),
    causeTypeIds: params.toSet(params.uuidList(req, 'causeTypeIds')),
    costs: params.toSet(params.enumList(req, 'cost', COST_FILTERS)),
    environments: params.toSet(params.enumList(req, 'environment', ENVIRONMENT_TYPES)),
    physicalLevels: params.toSet(params.strList(req, 'physicalLevel')),
    corporateFriendly: params.bool(req, 'corporateFriendly'),
    wheelchairAccessible: params.bool(req, 'wheelchairAccessible'),
    hasSpaces: params.bool(req, 'hasSpaces'),
  });
  if (!mapOnly) {
    Object.assign(criteria, {
      minDurationMinutes: params.int(req, 'minDurationMinutes'),
      maxDurationMinutes: params.int(req, 'maxDurationMinutes'),
      skills: params.strList(req, 'skills'),
      dbsRequired: params.bool(req, 'dbsRequired'),
      trainingRequired: params.bool(req, 'trainingRequired'),
      maxMinimumAge: params.int(req, 'maxMinimumAge'),
      noticeCompatible: params.bool(req, 'noticeCompatible'),
      parking: params.bool(req, 'parking'),
      publicTransport: params.bool(req, 'publicTransport'),
      sort: params.enumValue(req, 'sort', SORT_ORDERS),
    });
  } else {
    criteria.sort = 'SOONEST';
  }
  validateGeo(lat, lng, radiusKm);
  criteria.viewport = parseBoundingBox(params.str(req, 'bbox'));
  // An exact date is shorthand for a single-day range; "before" caps the range.
  criteria.dateFrom = date ?? dateFrom;
  criteria.dateTo = date ?? beforeDate ?? dateTo;
  return criteria;
}

const SEARCH_PARAMS = [
  'q', 'location', 'lat', 'lng', 'radiusKm', 'bbox', 'remote', 'date', 'dateFrom', 'dateTo', 'beforeDate',
  'timeOfDay', 'groupSize', 'activityTypeIds', 'causeTypeIds', 'cost', 'minDurationMinutes', 'maxDurationMinutes',
  'environment', 'physicalLevel', 'corporateFriendly', 'wheelchairAccessible', 'dbsRequired', 'trainingRequired',
  'maxMinimumAge', 'skills', 'hasSpaces', 'noticeCompatible', 'parking', 'publicTransport', 'sort', 'page', 'pageSize',
];

/** Public discovery (list, map and homepage strip) plus the opportunity lifecycle, dates and images. */
export function opportunityRoutes(routes: RouteRegistry): void {
  // ------------------------------------------------------------------ search

  routes.get('/api/opportunities/search', { tag: SEARCH_TAG, summary: 'Search approved opportunities', query: SEARCH_PARAMS }, (ctx) =>
    searchService.search(criteriaFrom(ctx.req, false), params.intOr(ctx.req, 'page', 0), params.intOr(ctx.req, 'pageSize', 0)),
  );

  routes.get(
    '/api/opportunities/map',
    { tag: SEARCH_TAG, summary: 'Map pins for the same filters', query: [...SEARCH_PARAMS, 'limit'] },
    (ctx) => searchService.mapPins(criteriaFrom(ctx.req, true), params.intOr(ctx.req, 'limit', 300)),
  );

  routes.get(
    '/api/opportunities/by-organisation/:organisationId',
    { tag: SEARCH_TAG, summary: 'The live opportunities of one organisation', query: ['page', 'pageSize'] },
    (ctx) =>
      searchService.publicListForOrganisation(
        params.pathUuid(ctx.req, 'organisationId'),
        params.intOr(ctx.req, 'page', 0),
        params.intOr(ctx.req, 'pageSize', 0),
      ),
  );

  routes.get(
    '/api/opportunities/featured',
    { tag: SEARCH_TAG, summary: 'A short list of soonest-starting opportunities for the homepage', query: ['limit'] },
    (ctx) => searchService.featured(params.intOr(ctx.req, 'limit', 6)),
  );

  // ------------------------------------------------------------------ opportunities

  routes.get('/api/opportunities/:id', { tag: TAG, summary: 'Opportunity detail' }, (ctx) =>
    opportunityService.get(params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/opportunities', { tag: TAG, summary: 'Create an opportunity', status: 201, body: OpportunityCreateRequest }, (ctx) =>
    opportunityService.create(ctx.userId(), ctx.body!.organisationId!, ctx.body!.details!),
  );

  routes.put('/api/opportunities/:id', { tag: TAG, summary: 'Update an opportunity', body: OpportunityUpdateRequest }, (ctx) =>
    opportunityService.updateOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.details!),
  );

  routes.delete('/api/opportunities/:id', { tag: TAG, summary: 'Archive an opportunity', status: 204 }, async (ctx) => {
    await opportunityService.archive(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });

  routes.post('/api/opportunities/:id/submit', { tag: TAG, summary: 'Submit an opportunity for approval' }, (ctx) =>
    opportunityService.submit(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post(
    '/api/opportunities/:id/confirm-availability',
    { tag: TAG, summary: 'Confirm the availability is still accurate' },
    (ctx) => opportunityService.confirmAvailability(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/opportunities/:id/archive', { tag: TAG, summary: 'Archive an opportunity' }, (ctx) =>
    opportunityService.archive(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/opportunities/:id/restore', { tag: TAG, summary: 'Restore an archived opportunity to draft' }, (ctx) =>
    opportunityService.restore(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.get(
    '/api/organisations/:orgId/opportunities',
    { tag: TAG, summary: "An organisation's opportunities", query: ['status', 'page', 'pageSize'] },
    (ctx) =>
      opportunityService.listForOrganisation(
        ctx.userId(),
        params.pathUuid(ctx.req, 'orgId'),
        params.enumValue(ctx.req, 'status', MODERATION_STATUSES),
        params.paging(ctx.req, config().search.defaultPageSize, config().search.maxPageSize),
      ),
  );

  // ------------------------------------------------------------------ slots

  routes.get('/api/opportunities/:id/slots', { tag: TAG, summary: 'Bookable dates for an opportunity', query: ['from', 'to'] }, (ctx) =>
    slotService.listPublic(params.pathUuid(ctx.req, 'id'), params.date(ctx.req, 'from'), params.date(ctx.req, 'to')),
  );

  routes.get(
    '/api/opportunities/:id/slots/manage',
    { tag: TAG, summary: 'All dates including past and closed, for the organisation' },
    (ctx) => slotService.listForOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.get('/api/opportunity-slots/:id', { tag: TAG, summary: 'One bookable date' }, (ctx) =>
    slotService.get(params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/opportunities/:id/slots', { tag: TAG, summary: 'Add a bookable date', status: 201, body: SlotCreateRequest }, (ctx) =>
    slotService.create(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.post(
    '/api/opportunities/:id/slots/generate',
    { tag: TAG, summary: 'Generate repeating dates from a pattern', status: 201, body: SlotGenerateRequest },
    (ctx) => slotService.generate(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.put('/api/opportunity-slots/:id', { tag: TAG, summary: 'Update a bookable date', body: SlotUpdateRequest }, (ctx) =>
    slotService.updateSlot(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.delete(
    '/api/opportunity-slots/:id',
    { tag: TAG, summary: 'Delete a bookable date that has no accepted bookings', status: 204 },
    async (ctx) => {
      await slotService.deleteSlot(ctx.userId(), params.pathUuid(ctx.req, 'id'));
    },
  );

  routes.post('/api/opportunity-slots/:id/cancel', { tag: TAG, summary: 'Cancel a date' }, (ctx) =>
    slotService.changeStatus(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'CANCELLED'),
  );

  routes.post('/api/opportunity-slots/:id/close', { tag: TAG, summary: 'Stop taking bookings for a date' }, (ctx) =>
    slotService.changeStatus(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'CLOSED'),
  );

  routes.post('/api/opportunity-slots/:id/open', { tag: TAG, summary: 'Reopen a date for bookings' }, (ctx) =>
    slotService.changeStatus(ctx.userId(), params.pathUuid(ctx.req, 'id'), 'OPEN'),
  );

  // ------------------------------------------------------------------ images

  routes.get('/api/opportunities/:id/images', { tag: TAG, summary: 'Images attached to an opportunity' }, (ctx) =>
    mediaService.listOpportunityImages(params.pathUuid(ctx.req, 'id')),
  );

  routes.post(
    '/api/opportunities/:id/images',
    { tag: TAG, summary: 'Attach an uploaded image to an opportunity', status: 201, body: AttachOpportunityImageRequest },
    (ctx) => mediaService.attachToOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.delete(
    '/api/opportunities/:id/images/:imageId',
    { tag: TAG, summary: 'Detach an image from an opportunity', status: 204 },
    async (ctx) => {
      await mediaService.detachFromOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'imageId'));
    },
  );

  routes.put('/api/opportunities/:id/images/:imageId/primary', { tag: TAG, summary: 'Make an image the primary one' }, (ctx) =>
    mediaService.makePrimary(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'imageId')),
  );
}
