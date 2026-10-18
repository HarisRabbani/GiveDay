import { apiClient } from './client';

export interface ActivityType {
  id: string;
  code: string;
  label: string;
  description: string | null;
}

export interface CauseType {
  id: string;
  code: string;
  label: string;
  description: string | null;
}

export interface PhysicalLevel {
  code: string;
  label: string;
  description: string | null;
}

export interface ReportReason {
  code: string;
  label: string;
  description: string | null;
}

export interface ReferenceData {
  activityTypes: ActivityType[];
  causeTypes: CauseType[];
  physicalLevels: PhysicalLevel[];
  reportReasons: ReportReason[];
}

export const referenceApi = {
  all: () => apiClient.get<ReferenceData>('/reference/all'),
  activityTypes: () => apiClient.get<ActivityType[]>('/reference/activity-types'),
  causeTypes: () => apiClient.get<CauseType[]>('/reference/cause-types'),
  physicalLevels: () => apiClient.get<PhysicalLevel[]>('/reference/physical-levels'),
  reportReasons: () => apiClient.get<ReportReason[]>('/reference/report-reasons'),
};
