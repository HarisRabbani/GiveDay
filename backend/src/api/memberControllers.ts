import type { Request } from 'express';
import { config } from '../config.js';
import {
  AVAILABILITY_POST_TYPES,
  BUDGET_PREFERENCES,
  ENVIRONMENT_PREFERENCES,
  INVITATION_STATUSES,
  PHYSICAL_PREFERENCES,
} from '../domain/enums.js';
import {
  AvailabilityPostRequest,
  BlockUserRequest,
  ContentReportRequest,
  InvitationSendRequest,
  NotificationPreferencesUpdateRequest,
  ReviewRequest,
  SavedSearchRequest,
  SendMessageRequest,
  StartConversationRequest,
  VolunteerProfileUpdateRequest,
} from '../dto/requests.js';
import { readUploadedFile } from '../http/multipart.js';
import * as params from '../http/params.js';
import { HANDLED, type RouteRegistry } from '../http/router.js';
import { AVAILABILITY_SORT_ORDERS, searchAvailability } from '../search/availabilityPostSearch.js';
import * as availabilityPostService from '../service/availabilityPostService.js';
import * as contentReportService from '../service/contentReportService.js';
import * as conversationService from '../service/conversationService.js';
import * as favouriteService from '../service/favouriteService.js';
import * as invitationService from '../service/invitationService.js';
import * as mediaService from '../service/mediaService.js';
import * as messageService from '../service/messageService.js';
import * as notificationService from '../service/notificationService.js';
import * as reviewService from '../service/reviewService.js';
import * as savedSearchService from '../service/savedSearchService.js';
import * as userBlockService from '../service/userBlockService.js';
import * as exportService from '../service/userDataExportService.js';
import * as profileService from '../service/volunteerProfileService.js';
import { ApiException } from '../support/apiException.js';

function paging(req: Request) {
  return params.paging(req, config().search.defaultPageSize, config().search.maxPageSize);
}

/** Volunteer availability posts: the reverse side of the marketplace. */
function availabilityPostRoutes(routes: RouteRegistry): void {
  const TAG = 'Availability posts';
  routes.get('/api/availability-posts/mine', { tag: TAG, summary: "The caller's availability posts", query: ['page', 'pageSize'] }, (ctx) =>
    availabilityPostService.listMine(ctx.userId(), paging(ctx.req)),
  );
  routes.post('/api/availability-posts', { tag: TAG, summary: 'Publish availability', status: 201, body: AvailabilityPostRequest }, (ctx) =>
    availabilityPostService.create(ctx.userId(), ctx.body!),
  );
  routes.get(
    '/api/availability-posts/search',
    {
      tag: TAG,
      summary: 'Discover volunteers who have published availability',
      query: [
        'organisationId', 'q', 'location', 'lat', 'lng', 'radiusKm', 'dateFrom', 'dateTo', 'weekdays', 'minVolunteers',
        'maxVolunteers', 'activityTypeIds', 'causeTypeIds', 'skills', 'budgetPreference', 'environmentPreference',
        'physicalPreference', 'earliestStartBefore', 'latestFinishAfter', 'postType', 'sort', 'page', 'pageSize',
      ],
    },
    (ctx) => {
      const { req } = ctx;
      const organisationId = params.requiredUuid(req, 'organisationId');
      const criteria = {
        textQuery: params.str(req, 'q'),
        location: params.str(req, 'location'),
        latitude: params.decimal(req, 'lat'),
        longitude: params.decimal(req, 'lng'),
        radiusKm: params.int(req, 'radiusKm'),
        dateFrom: params.date(req, 'dateFrom'),
        dateTo: params.date(req, 'dateTo'),
        weekdays: params.toSet(params.intList(req, 'weekdays')),
        minVolunteers: params.int(req, 'minVolunteers'),
        maxVolunteers: params.int(req, 'maxVolunteers'),
        activityTypeIds: params.toSet(params.uuidList(req, 'activityTypeIds')),
        causeTypeIds: params.toSet(params.uuidList(req, 'causeTypeIds')),
        skills: params.strList(req, 'skills'),
        budgetPreference: params.enumValue(req, 'budgetPreference', BUDGET_PREFERENCES),
        environmentPreference: params.enumValue(req, 'environmentPreference', ENVIRONMENT_PREFERENCES),
        physicalPreference: params.enumValue(req, 'physicalPreference', PHYSICAL_PREFERENCES),
        earliestStartBefore: params.time(req, 'earliestStartBefore'),
        latestFinishAfter: params.time(req, 'latestFinishAfter'),
        postType: params.enumValue(req, 'postType', AVAILABILITY_POST_TYPES),
        sort: params.enumValue(req, 'sort', AVAILABILITY_SORT_ORDERS),
      };
      const page = params.intOr(req, 'page', 0);
      const pageSize = params.intOr(req, 'pageSize', 0);
      return searchAvailability(ctx.userId(), organisationId, criteria, page, pageSize);
    },
  );
  routes.get('/api/availability-posts/:id', { tag: TAG, summary: 'One availability post' }, (ctx) =>
    availabilityPostService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.put('/api/availability-posts/:id', { tag: TAG, summary: 'Update an availability post', body: AvailabilityPostRequest }, (ctx) =>
    availabilityPostService.updatePost(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );
  routes.delete('/api/availability-posts/:id', { tag: TAG, summary: 'Archive an availability post', status: 204 }, async (ctx) => {
    await availabilityPostService.archive(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.post('/api/availability-posts/:id/submit', { tag: TAG, summary: 'Submit an availability post for approval' }, (ctx) =>
    availabilityPostService.submit(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/availability-posts/:id/archive', { tag: TAG, summary: 'Archive an availability post' }, (ctx) =>
    availabilityPostService.archive(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
}

/** Internal conversations between volunteers and organisations. */
function conversationRoutes(routes: RouteRegistry): void {
  const TAG = 'Messaging';
  routes.get('/api/conversations', { tag: TAG, summary: "The caller's conversations", query: ['page', 'pageSize'] }, (ctx) =>
    conversationService.list(ctx.userId(), paging(ctx.req)),
  );
  routes.get(
    '/api/conversations/unread-count',
    { tag: TAG, summary: 'Conversations with unread messages, for the header badge' },
    async (ctx) => ({ count: await messageService.totalUnreadConversations(ctx.userId()) }),
  );
  routes.post(
    '/api/conversations/start',
    {
      tag: TAG,
      summary: 'Start or find a conversation about an opportunity, booking or invitation',
      status: 201,
      body: StartConversationRequest,
    },
    async (ctx) => {
      const userId = ctx.userId();
      const body = ctx.body!;
      let conversationId: string;
      if (body.opportunityId !== null) {
        conversationId = await conversationService.startOpportunityConversation(userId, body.opportunityId, body.message);
      } else if (body.bookingId !== null) {
        conversationId = await conversationService.startOrFindBookingConversation(body.bookingId);
      } else if (body.invitationId !== null) {
        conversationId = await conversationService.startOrFindInvitationConversation(body.invitationId, body.message);
      } else {
        throw ApiException.badRequest('conversation.start_target_required', 'Provide an opportunityId, bookingId or invitationId');
      }
      return conversationService.get(userId, conversationId);
    },
  );
  routes.get('/api/conversations/:id', { tag: TAG, summary: 'One conversation, visible only to its participants' }, (ctx) =>
    conversationService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.get('/api/conversations/:id/messages', { tag: TAG, summary: 'Messages in a conversation', query: ['page', 'pageSize'] }, (ctx) =>
    messageService.list(ctx.userId(), params.pathUuid(ctx.req, 'id'), paging(ctx.req)),
  );
  routes.post('/api/conversations/:id/messages', { tag: TAG, summary: 'Post a message', status: 201, body: SendMessageRequest }, (ctx) =>
    messageService.send(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!.body),
  );
  routes.delete(
    '/api/conversations/:id/messages/:messageId',
    { tag: TAG, summary: 'Retract a message you sent', status: 204 },
    async (ctx) => {
      await messageService.deleteMessage(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'messageId'));
    },
  );
  routes.post('/api/conversations/:id/read', { tag: TAG, summary: 'Mark a conversation as read', status: 204 }, async (ctx) => {
    await messageService.markRead(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
}

/** Saved opportunities and organisations. */
function favouriteRoutes(routes: RouteRegistry): void {
  const TAG = 'Favourites';
  routes.get('/api/favourites/opportunities', { tag: TAG, summary: "The caller's favourited opportunities", query: ['page', 'pageSize'] }, (ctx) =>
    favouriteService.listOpportunities(ctx.userId(), paging(ctx.req)),
  );
  routes.post('/api/favourites/opportunities/:id', { tag: TAG, summary: 'Favourite an opportunity (idempotent)', status: 204 }, async (ctx) => {
    await favouriteService.addOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.delete('/api/favourites/opportunities/:id', { tag: TAG, summary: 'Unfavourite an opportunity', status: 204 }, async (ctx) => {
    await favouriteService.removeOpportunity(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.get('/api/favourites/organisations', { tag: TAG, summary: "The caller's favourited organisations", query: ['page', 'pageSize'] }, (ctx) =>
    favouriteService.listOrganisations(ctx.userId(), paging(ctx.req)),
  );
  routes.post('/api/favourites/organisations/:id', { tag: TAG, summary: 'Favourite an organisation (idempotent)', status: 204 }, async (ctx) => {
    await favouriteService.addOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.delete('/api/favourites/organisations/:id', { tag: TAG, summary: 'Unfavourite an organisation', status: 204 }, async (ctx) => {
    await favouriteService.removeOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
}

/** Organisations inviting volunteers who published availability. */
function invitationRoutes(routes: RouteRegistry): void {
  const TAG = 'Invitations';
  routes.post('/api/invitations', { tag: TAG, summary: 'Invite a volunteer to an opportunity', status: 201, body: InvitationSendRequest }, (ctx) =>
    invitationService.send(ctx.userId(), ctx.body!),
  );
  routes.get('/api/invitations/mine', { tag: TAG, summary: 'Invitations addressed to the caller', query: ['status', 'page', 'pageSize'] }, (ctx) =>
    invitationService.listForRecipient(ctx.userId(), params.enumValue(ctx.req, 'status', INVITATION_STATUSES), paging(ctx.req)),
  );
  routes.get(
    '/api/organisations/:orgId/invitations',
    { tag: TAG, summary: 'Invitations an organisation has sent', query: ['status', 'page', 'pageSize'] },
    (ctx) =>
      invitationService.listForOrganisation(
        ctx.userId(),
        params.pathUuid(ctx.req, 'orgId'),
        params.enumValue(ctx.req, 'status', INVITATION_STATUSES),
        paging(ctx.req),
      ),
  );
  routes.get('/api/invitations/:id', { tag: TAG, summary: 'One invitation' }, (ctx) =>
    invitationService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/invitations/:id/accept', { tag: TAG, summary: 'Accept an invitation' }, (ctx) =>
    invitationService.accept(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/invitations/:id/decline', { tag: TAG, summary: 'Decline an invitation' }, (ctx) =>
    invitationService.decline(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.post('/api/invitations/:id/withdraw', { tag: TAG, summary: 'Withdraw an invitation' }, (ctx) =>
    invitationService.withdraw(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
}

/** Image upload and delivery. */
function mediaRoutes(routes: RouteRegistry): void {
  const TAG = 'Media';
  routes.post('/api/media', { tag: TAG, summary: 'Upload an image', status: 201, rawBody: true }, async (ctx) => {
    const userId = ctx.userId();
    return mediaService.upload(userId, await readUploadedFile(ctx.req, 'file'));
  });
  const serve = (thumbnail: boolean) => async (ctx: Parameters<Parameters<RouteRegistry['get']>[2]>[0]) => {
    const image = await mediaService.read(params.pathUuid(ctx.req, 'id'), thumbnail);
    const { res } = ctx;
    res.status(200);
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Content-Length', String(image.sizeBytes));
    // Media is immutable once stored: a new upload gets a new id, so a long cache lifetime
    // is safe and keeps search result pages cheap.
    res.setHeader('Cache-Control', 'max-age=2592000, public');
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    res.setHeader('Content-Disposition', 'inline');
    // Belt and braces: never let a stored file be sniffed into something active.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(ctx.req.method === 'HEAD' ? undefined : image.content);
    return HANDLED;
  };
  routes.get('/api/media/:id/file', { tag: TAG, summary: 'Fetch a full-size image' }, serve(false));
  routes.get('/api/media/:id/thumbnail', { tag: TAG, summary: 'Fetch a thumbnail' }, serve(true));
  routes.delete('/api/media/:id', { tag: TAG, summary: 'Delete an uploaded image', status: 204 }, async (ctx) => {
    await mediaService.deleteMedia(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
}

/** The caller's in-app notifications. */
function notificationRoutes(routes: RouteRegistry): void {
  const TAG = 'Notifications';
  routes.get('/api/notifications', { tag: TAG, summary: "The caller's notifications", query: ['unreadOnly', 'page', 'pageSize'] }, (ctx) =>
    notificationService.list(ctx.userId(), params.boolOr(ctx.req, 'unreadOnly', false), paging(ctx.req)),
  );
  routes.get('/api/notifications/unread-count', { tag: TAG, summary: 'Unread notification count, for the header badge' }, async (ctx) => ({
    count: await notificationService.unreadCount(ctx.userId()),
  }));
  routes.post('/api/notifications/read-all', { tag: TAG, summary: 'Mark every notification as read', status: 204 }, async (ctx) => {
    await notificationService.markAllRead(ctx.userId());
  });
  routes.post('/api/notifications/:id/read', { tag: TAG, summary: 'Mark one notification as read', status: 204 }, async (ctx) => {
    await notificationService.markRead(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.delete('/api/notifications/:id', { tag: TAG, summary: 'Delete one notification', status: 204 }, async (ctx) => {
    await notificationService.deleteNotification(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
}

/** The signed-in volunteer's own profile, preferences and data rights. */
function profileRoutes(routes: RouteRegistry): void {
  const TAG = 'Profile';
  routes.get('/api/profile', { tag: TAG, summary: "The caller's profile" }, (ctx) => profileService.get(ctx.userId()));
  routes.put('/api/profile', { tag: TAG, summary: "Update the caller's profile", body: VolunteerProfileUpdateRequest }, (ctx) =>
    profileService.updateProfile(ctx.userId(), ctx.body!),
  );
  routes.get('/api/profile/notification-preferences', { tag: TAG, summary: 'Email notification preferences' }, (ctx) =>
    profileService.getPreferences(ctx.userId()),
  );
  routes.put(
    '/api/profile/notification-preferences',
    { tag: TAG, summary: 'Update email notification preferences', body: NotificationPreferencesUpdateRequest },
    (ctx) => profileService.updatePreferences(ctx.userId(), ctx.body!),
  );
  routes.get('/api/profile/export', { tag: TAG, summary: 'Download everything GiveDay holds about the caller' }, async (ctx) => {
    const data = await exportService.exportData(ctx.userId());
    ctx.res.status(200);
    ctx.res.setHeader('Content-Type', 'application/json');
    ctx.res.setHeader('Content-Disposition', 'attachment; filename="giveday-my-data.json"');
    ctx.res.end(JSON.stringify(data));
    return HANDLED;
  });
  // The record is anonymised rather than deleted so that the bookings organisations relied
  // on, and the moderation audit trail, stay coherent. The session ends immediately.
  routes.delete('/api/profile', { tag: TAG, summary: "Close and anonymise the caller's account", status: 204 }, async (ctx) => {
    await profileService.deleteAccount(ctx.userId());
    ctx.req.giveday.session.invalidate();
  });
}

/** Reporting content that breaks the rules. */
function reportRoutes(routes: RouteRegistry): void {
  const TAG = 'Reports';
  routes.post('/api/reports', { tag: TAG, summary: 'Report a piece of content', status: 201, body: ContentReportRequest }, (ctx) =>
    contentReportService.create(ctx.userId(), ctx.body!),
  );
  routes.get('/api/reports/mine', { tag: TAG, summary: 'Reports the caller has raised', query: ['page', 'pageSize'] }, (ctx) =>
    contentReportService.listMine(ctx.userId(), paging(ctx.req)),
  );
}

/** Volunteer and organisation reviews of a completed booking. */
function reviewRoutes(routes: RouteRegistry): void {
  const TAG = 'Reviews';
  routes.get(
    '/api/opportunities/:id/reviews',
    { tag: TAG, summary: 'Public reviews for an opportunity, with the rating breakdown', query: ['page', 'pageSize'] },
    (ctx) => reviewService.listForOpportunity(params.pathUuid(ctx.req, 'id'), paging(ctx.req)),
  );
  routes.get(
    '/api/organisations/:id/reviews',
    { tag: TAG, summary: 'Public reviews for an organisation, with the rating breakdown', query: ['page', 'pageSize'] },
    (ctx) => reviewService.listForOrganisation(params.pathUuid(ctx.req, 'id'), paging(ctx.req)),
  );
  routes.post('/api/reviews', { tag: TAG, summary: 'Write a review for a completed booking', status: 201, body: ReviewRequest }, (ctx) =>
    reviewService.create(ctx.userId(), ctx.body!),
  );
  routes.get('/api/reviews/mine', { tag: TAG, summary: 'Reviews the caller has written', query: ['page', 'pageSize'] }, (ctx) =>
    reviewService.listMine(ctx.userId(), paging(ctx.req)),
  );
  routes.get('/api/reviews/pending', { tag: TAG, summary: 'Completed bookings the caller has not yet reviewed' }, (ctx) =>
    reviewService.listPending(ctx.userId()),
  );
  routes.get(
    '/api/reviews/about-volunteer/:userId',
    { tag: TAG, summary: 'Private reputation for a volunteer, visible to a verified organisation member', query: ['page', 'pageSize'] },
    (ctx) => reviewService.listAboutVolunteer(ctx.userId(), params.pathUuid(ctx.req, 'userId'), paging(ctx.req)),
  );
  routes.delete('/api/reviews/:id', { tag: TAG, summary: 'Delete a review (its author, or a platform admin)', status: 204 }, async (ctx) => {
    await reviewService.deleteReview(ctx.userId(), ctx.isPlatformAdmin(), params.pathUuid(ctx.req, 'id'));
  });
}

/** Persisted search filters with optional email alerts. */
function savedSearchRoutes(routes: RouteRegistry): void {
  const TAG = 'Saved searches';
  routes.get('/api/saved-searches', { tag: TAG, summary: "The caller's saved searches" }, (ctx) => savedSearchService.list(ctx.userId()));
  routes.post('/api/saved-searches', { tag: TAG, summary: 'Save a search', status: 201, body: SavedSearchRequest }, (ctx) =>
    savedSearchService.create(ctx.userId(), ctx.body!),
  );
  routes.get('/api/saved-searches/:id', { tag: TAG, summary: 'One saved search' }, (ctx) =>
    savedSearchService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );
  routes.put('/api/saved-searches/:id', { tag: TAG, summary: 'Update a saved search', body: SavedSearchRequest }, (ctx) =>
    savedSearchService.updateSavedSearch(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );
  routes.delete('/api/saved-searches/:id', { tag: TAG, summary: 'Delete a saved search', status: 204 }, async (ctx) => {
    await savedSearchService.deleteSavedSearch(ctx.userId(), params.pathUuid(ctx.req, 'id'));
  });
  routes.post(
    '/api/saved-searches/:id/run',
    { tag: TAG, summary: 'Run a saved search through the live search engine', query: ['page', 'pageSize'] },
    (ctx) =>
      savedSearchService.run(
        ctx.userId(),
        params.pathUuid(ctx.req, 'id'),
        params.intOr(ctx.req, 'page', 0),
        params.intOr(ctx.req, 'pageSize', 0),
      ),
  );
}

/** Preventing another user from messaging the caller. */
function blockRoutes(routes: RouteRegistry): void {
  const TAG = 'Blocking';
  routes.post('/api/blocks', { tag: TAG, summary: 'Block a user', status: 201, body: BlockUserRequest }, (ctx) =>
    userBlockService.block(ctx.userId(), ctx.body!.userId!),
  );
  routes.delete('/api/blocks/:userId', { tag: TAG, summary: 'Unblock a user', status: 204 }, async (ctx) => {
    await userBlockService.unblock(ctx.userId(), params.pathUuid(ctx.req, 'userId'));
  });
  routes.get('/api/blocks', { tag: TAG, summary: 'Users the caller has blocked' }, (ctx) => userBlockService.list(ctx.userId()));
}

export function memberRoutes(routes: RouteRegistry): void {
  availabilityPostRoutes(routes);
  conversationRoutes(routes);
  favouriteRoutes(routes);
  invitationRoutes(routes);
  mediaRoutes(routes);
  notificationRoutes(routes);
  profileRoutes(routes);
  reportRoutes(routes);
  reviewRoutes(routes);
  savedSearchRoutes(routes);
  blockRoutes(routes);
}
