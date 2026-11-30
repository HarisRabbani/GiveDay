import { config } from '../config.js';
import {
  AttachOrganisationImageRequest,
  CreateOrganisationRequest,
  InviteMemberRequest,
  UpdateMemberRequest,
  UpdateOrganisationRequest,
} from '../dto/requests.js';
import * as params from '../http/params.js';
import type { RouteRegistry } from '../http/router.js';
import * as mediaService from '../service/mediaService.js';
import * as memberService from '../service/organisationMemberService.js';
import * as organisationService from '../service/organisationService.js';
import * as volunteerContactService from '../service/volunteerContactService.js';

const TAG = 'Organisations';

/** Organisation profiles, verification and membership. */
export function organisationRoutes(routes: RouteRegistry): void {
  const paging = (req: Parameters<typeof params.paging>[0]) =>
    params.paging(req, config().search.defaultPageSize, config().search.maxPageSize);

  routes.post('/api/organisations', { tag: TAG, summary: 'Create an organisation', status: 201, body: CreateOrganisationRequest }, (ctx) =>
    organisationService.create(ctx.userId(), ctx.body!),
  );

  routes.get('/api/organisations/mine', { tag: TAG, summary: 'Organisations the caller belongs to' }, (ctx) =>
    organisationService.listMine(ctx.userId()),
  );

  routes.get(
    '/api/organisations',
    { tag: TAG, summary: 'Public directory of verified organisations', query: ['q', 'page', 'pageSize'] },
    (ctx) => organisationService.directory(params.str(ctx.req, 'q'), paging(ctx.req)),
  );

  routes.get('/api/organisations/:id', { tag: TAG, summary: 'Full organisation detail, for its members' }, (ctx) =>
    organisationService.get(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.put('/api/organisations/:id', { tag: TAG, summary: 'Update an organisation', body: UpdateOrganisationRequest }, (ctx) =>
    organisationService.updateOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.get('/api/organisations/:id/public', { tag: TAG, summary: 'Public organisation profile' }, (ctx) =>
    organisationService.getPublic(params.pathUuid(ctx.req, 'id')),
  );

  routes.get('/api/organisations/slug/:slug', { tag: TAG, summary: 'Public organisation profile by slug' }, (ctx) =>
    organisationService.getPublicBySlug(params.pathStr(ctx.req, 'slug')),
  );

  routes.post('/api/organisations/:id/submit-verification', { tag: TAG, summary: 'Submit an organisation for verification' }, (ctx) =>
    organisationService.submitForVerification(ctx.userId(), params.pathUuid(ctx.req, 'id')),
  );

  routes.get('/api/organisations/:id/images', { tag: TAG, summary: "Images on an organisation's profile" }, (ctx) =>
    mediaService.listOrganisationImages(params.pathUuid(ctx.req, 'id')),
  );

  routes.post(
    '/api/organisations/:id/images',
    {
      tag: TAG,
      summary: "Attach an uploaded image to an organisation's profile",
      status: 201,
      body: AttachOrganisationImageRequest,
    },
    (ctx) => mediaService.attachToOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.delete(
    '/api/organisations/:id/images/:imageId',
    { tag: TAG, summary: "Remove an image from an organisation's profile", status: 204 },
    async (ctx) => {
      await mediaService.detachFromOrganisation(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'imageId'));
    },
  );

  routes.get(
    '/api/organisations/:id/volunteers/:volunteerId/contact',
    {
      tag: TAG,
      summary: "A volunteer's contact email, if they accepted an invitation from this organisation and chose to share it",
    },
    (ctx) =>
      volunteerContactService.forOrganisation(
        ctx.userId(),
        params.pathUuid(ctx.req, 'id'),
        params.pathUuid(ctx.req, 'volunteerId'),
      ),
  );

  routes.get('/api/organisations/:id/members', { tag: TAG, summary: 'List organisation members', query: ['page', 'pageSize'] }, (ctx) =>
    memberService.list(ctx.userId(), params.pathUuid(ctx.req, 'id'), paging(ctx.req)),
  );

  routes.post(
    '/api/organisations/:id/members',
    { tag: TAG, summary: 'Add an existing GiveDay account to the organisation', status: 201, body: InviteMemberRequest },
    (ctx) => memberService.invite(ctx.userId(), params.pathUuid(ctx.req, 'id'), ctx.body!),
  );

  routes.patch(
    '/api/organisations/:id/members/:memberId',
    { tag: TAG, summary: "Change a member's role or status", body: UpdateMemberRequest },
    (ctx) =>
      memberService.updateMember(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'memberId'), ctx.body!),
  );

  routes.delete(
    '/api/organisations/:id/members/:memberId',
    { tag: TAG, summary: 'Remove a member from the organisation', status: 204 },
    async (ctx) => {
      await memberService.removeMember(ctx.userId(), params.pathUuid(ctx.req, 'id'), params.pathUuid(ctx.req, 'memberId'));
    },
  );
}
