import { apiClient } from './client';
import { toQuery } from './queryString';
import type { PublicOrganisationResponse } from './organisations';
import type { OrganisationSummary, PageResponse } from './types';

export interface FavouriteOpportunityResponse {
  opportunityId: string;
  title: string;
  summary: string;
  organisation: OrganisationSummary;
  primaryImageMediaId: string | null;
  city: string | null;
  postcode: string | null;
  remote: boolean;
  ratingAverage: number | null;
  ratingCount: number;
  favouritedAt: string;
}

export interface FavouriteOrganisationResponse {
  organisation: PublicOrganisationResponse;
  favouritedAt: string;
}

export const favouritesApi = {
  opportunities: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<FavouriteOpportunityResponse>>(
      `/favourites/opportunities?${toQuery({ page, pageSize })}`,
    ),
  addOpportunity: (opportunityId: string) =>
    apiClient.post<void>(`/favourites/opportunities/${opportunityId}`),
  removeOpportunity: (opportunityId: string) =>
    apiClient.delete<void>(`/favourites/opportunities/${opportunityId}`),
  organisations: (page = 0, pageSize?: number) =>
    apiClient.get<PageResponse<FavouriteOrganisationResponse>>(
      `/favourites/organisations?${toQuery({ page, pageSize })}`,
    ),
  addOrganisation: (organisationId: string) =>
    apiClient.post<void>(`/favourites/organisations/${organisationId}`),
  removeOrganisation: (organisationId: string) =>
    apiClient.delete<void>(`/favourites/organisations/${organisationId}`),
};
