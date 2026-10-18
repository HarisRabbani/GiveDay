import { apiClient } from './client';
import { toQuery } from './queryString';
import type { OpportunitySummary, OrganisationSummary, PageResponse } from './types';

export type ReviewDirection = 'VOLUNTEER_TO_ORGANISATION' | 'ORGANISATION_TO_VOLUNTEER';
export type ReviewStatus = 'PUBLISHED' | 'SUSPENDED' | 'REMOVED';

export interface ReviewRequest {
  bookingId: string;
  direction: ReviewDirection;
  overallRating?: number;
  communicationRating?: number;
  organisationRating?: number;
  accuracyRating?: number;
  reliabilityRating?: number;
  preparednessRating?: number;
  comment?: string;
}

export interface ReviewResponse {
  id: string;
  bookingId: string;
  bookingReference: string;
  direction: ReviewDirection;
  authorUserId: string;
  authorDisplayName: string;
  organisationId: string | null;
  organisationName: string | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
  subjectUserId: string | null;
  subjectDisplayName: string | null;
  overallRating: number | null;
  communicationRating: number | null;
  organisationRating: number | null;
  accuracyRating: number | null;
  reliabilityRating: number | null;
  preparednessRating: number | null;
  comment: string | null;
  status: ReviewStatus;
  createdAt: string;
}

export interface PendingReviewResponse {
  bookingId: string;
  bookingReference: string;
  opportunity: OpportunitySummary;
  organisation: OrganisationSummary;
  slotDate: string;
}

/** Aggregate rating shown alongside a page of reviews: the average, count and 1-5 spread. */
export interface RatingBreakdownResponse {
  average: number | null;
  count: number;
  breakdown: Record<number, number>;
}

/** A page of public reviews plus the aggregate rating they are drawn from. */
export interface ReviewsPageResponse {
  reviews: PageResponse<ReviewResponse>;
  rating: RatingBreakdownResponse;
}

export const reviewsApi = {
  mine: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<ReviewResponse>>(`/reviews/mine?${toQuery({ page, pageSize })}`),
  pending: () => apiClient.get<PendingReviewResponse[]>('/reviews/pending'),
  create: (request: ReviewRequest) => apiClient.post<ReviewResponse>('/reviews', request),
  delete: (id: string) => apiClient.delete<void>(`/reviews/${id}`),
  // Note: unlike `mine`, these two return the rating breakdown alongside the page
  // (see `ReviewController.forOpportunity`/`forOrganisation` and `ReviewsPageResponse` on the backend).
  forOpportunity: (opportunityId: string, page = 0, pageSize?: number) =>
    apiClient.get<ReviewsPageResponse>(
      `/opportunities/${opportunityId}/reviews?${toQuery({ page, pageSize })}`,
    ),
  forOrganisation: (organisationId: string, page = 0, pageSize?: number) =>
    apiClient.get<ReviewsPageResponse>(
      `/organisations/${organisationId}/reviews?${toQuery({ page, pageSize })}`,
    ),
};
