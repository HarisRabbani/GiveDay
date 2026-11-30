import { config } from '../config.js';
import { BOOKING_STATUSES } from '../domain/enums.js';
import { BookingCancelRequest, BookingDecisionRequest, BookingRequest, WaitlistJoinRequest } from '../dto/requests.js';
import * as params from '../http/params.js';
import { HANDLED, type RouteRegistry } from '../http/router.js';
import * as bookingService from '../service/bookingService.js';
import * as recordService from '../service/volunteeringRecordService.js';

const TAG = 'Bookings';

function paging(req: Parameters<typeof params.paging>[0]) {
  return params.paging(req, config().search.defaultPageSize, config().search.maxPageSize);
}

/** Requesting, confirming and recording volunteering, and waiting lists. */
export function bookingRoutes(routes: RouteRegistry): void {
  routes.post('/api/bookings', { tag: TAG, summary: 'Request a place on a date', status: 201, body: BookingRequest }, (ctx) =>
    bookingService.request(ctx.userId(), ctx.body!),
  );

  routes.get(
    '/api/bookings/mine',
    { tag: TAG, summary: "The caller's bookings", query: ['status', 'upcoming', 'page', 'pageSize'] },
    (ctx) =>
      bookingService.listForVolunteer(
        ctx.userId(),
        params.enumValue(ctx.req, 'status', BOOKING_STATUSES),
        params.boolOr(ctx.req, 'upcoming', false),
        paging(ctx.req),
      ),
  );

  routes.get('/api/bookings/:id', { tag: TAG, summary: 'One booking' }, (ctx) =>
    bookingService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/bookings/:id/withdraw', { tag: TAG, summary: 'Withdraw a request that has not been answered' }, (ctx) =>
    bookingService.withdraw(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post(
    '/api/bookings/:id/cancel',
    { tag: TAG, summary: 'Cancel a confirmed booking', body: BookingCancelRequest },
    (ctx) => bookingService.cancel(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.cancellationReason),
  );

  routes.post(
    '/api/bookings/:id/accept',
    { tag: TAG, summary: 'Accept a booking request', body: BookingDecisionRequest, bodyRequired: false },
    (ctx) => bookingService.accept(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body?.organisationResponse ?? null),
  );

  routes.post(
    '/api/bookings/:id/decline',
    { tag: TAG, summary: 'Decline a booking request', body: BookingDecisionRequest, bodyRequired: false },
    (ctx) => bookingService.decline(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body?.organisationResponse ?? null),
  );

  routes.post('/api/bookings/:id/complete', { tag: TAG, summary: 'Record that the session happened' }, (ctx) =>
    bookingService.complete(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.post('/api/bookings/:id/no-show', { tag: TAG, summary: 'Record that the volunteers did not attend' }, (ctx) =>
    bookingService.markNoShow(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.get('/api/bookings/:id/calendar.ics', { tag: TAG, summary: 'Download the booking as a calendar file' }, async (ctx) => {
    const download = await recordService.calendarFor(ctx.userId(), params.pathUuid(ctx.req, 'id'));
    ctx.res.status(200);
    ctx.res.setHeader('Content-Type', 'text/calendar;charset=UTF-8');
    ctx.res.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
    ctx.res.end(download.content);
    return HANDLED;
  });

  routes.get(
    '/api/bookings/:id/confirmation.pdf',
    { tag: TAG, summary: 'Download a volunteering confirmation for an employer' },
    async (ctx) => {
      const download = await recordService.confirmationFor(ctx.userId(), params.pathUuid(ctx.req, 'id'));
      ctx.res.status(200);
      ctx.res.setHeader('Content-Type', 'application/pdf');
      ctx.res.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
      ctx.res.end(download.content);
      return HANDLED;
    },
  );

  routes.get(
    '/api/organisations/:orgId/bookings',
    {
      tag: TAG,
      summary: 'Booking requests for an organisation, filterable by status, date range, opportunity or a single date',
      query: ['status', 'from', 'to', 'opportunityId', 'slotId', 'page', 'pageSize'],
    },
    (ctx) =>
      bookingService.listForOrganisation(
        ctx.userId(),
        params.pathUuid(ctx.req, 'orgId'),
        {
          status: params.enumValue(ctx.req, 'status', BOOKING_STATUSES),
          from: params.date(ctx.req, 'from'),
          to: params.date(ctx.req, 'to'),
          opportunityId: params.uuid(ctx.req, 'opportunityId'),
          slotId: params.uuid(ctx.req, 'slotId'),
        },
        paging(ctx.req),
      ),
  );

  routes.get(
    '/api/organisations/:orgId/upcoming-teams',
    { tag: TAG, summary: 'Confirmed volunteer teams coming up', query: ['page', 'pageSize'] },
    (ctx) => bookingService.upcomingTeams(ctx.userId(), params.pathUuid(ctx.req, 'orgId'), paging(ctx.req)),
  );

  routes.get('/api/my/history', { tag: TAG, summary: 'Completed volunteering', query: ['page', 'pageSize'] }, (ctx) =>
    recordService.history(ctx.userId(), paging(ctx.req)),
  );

  // ------------------------------------------------------------------ waitlist

  routes.post(
    '/api/opportunity-slots/:id/waitlist',
    { tag: TAG, summary: 'Join the waiting list for a full date', status: 201, body: WaitlistJoinRequest, bodyRequired: false },
    async (ctx) => {
      await bookingService.joinWaitlist(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body === null ? 1 : ctx.body.partySize);
    },
  );

  routes.delete('/api/opportunity-slots/:id/waitlist', { tag: TAG, summary: 'Leave a waiting list', status: 204 }, async (ctx) => {
    await bookingService.leaveWaitlist(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });

  routes.post(
    '/api/opportunity-slots/:id/waitlist/claim',
    { tag: TAG, summary: 'Take up a place offered to you from the waiting list', status: 201 },
    (ctx) => bookingService.claimWaitlistOffer(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.get('/api/opportunity-slots/:id/waitlist', { tag: TAG, summary: 'Who is waiting for a place' }, (ctx) =>
    bookingService.listWaitlist(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
}
