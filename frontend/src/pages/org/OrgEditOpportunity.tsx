import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import {
  opportunitiesApi,
  type OpportunityDetailResponse,
  type OpportunityDetailsRequest,
} from '../../api/opportunities';
import { Alert } from '../../components/ui/Alert';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { OpportunityForm, type OpportunityFormValues } from './OpportunityForm';
import { OrgLayout } from './OrgLayout';

function toFormValues(opportunity: OpportunityDetailResponse): OpportunityFormValues {
  return {
    title: opportunity.title,
    summary: opportunity.summary,
    description: opportunity.description,
    whatYouWillDo: opportunity.whatYouWillDo ?? '',
    impactDescription: opportunity.impactDescription ?? '',
    activityTypeIds: opportunity.activityTypes.map((activity) => activity.id),
    causeTypeIds: opportunity.causeTypes.map((cause) => cause.id),
    skills: [
      ...opportunity.requiredSkills.map((skill) => ({ skill, required: true })),
      ...opportunity.optionalSkills.map((skill) => ({ skill, required: false })),
    ],
    corporateFriendly: opportunity.corporateFriendly,
    scheduleType: opportunity.scheduleType,
    environment: opportunity.environment,
    physicalLevelCode: opportunity.physicalLevel.code,
    minimumAge: opportunity.minimumAge,
    under18WithAdult: opportunity.under18WithAdult,
    dbsRequired: opportunity.dbsRequired,
    trainingRequired: opportunity.trainingRequired,
    trainingDetails: opportunity.trainingDetails ?? '',
    equipmentProvided: opportunity.equipmentProvided ?? '',
    whatToBring: opportunity.whatToBring ?? '',
    whatWeProvide: opportunity.whatWeProvide ?? '',
    refreshmentsInfo: opportunity.refreshmentsInfo ?? '',
    toiletsInfo: opportunity.toiletsInfo ?? '',
    accessibilityInfo: opportunity.accessibilityInfo ?? '',
    wheelchairAccessible: opportunity.wheelchairAccessible,
    parkingInfo: opportunity.parkingInfo ?? '',
    parkingAvailable: opportunity.parkingAvailable,
    publicTransportInfo: opportunity.publicTransportInfo ?? '',
    publicTransportNearby: opportunity.publicTransportNearby,
    weatherDependent: opportunity.weatherDependent,
    expensesInfo: opportunity.expensesInfo ?? '',
    expensesCovered: opportunity.expensesCovered,
    costType: opportunity.costType,
    costAmount: opportunity.costAmount ?? '',
    costDescription: opportunity.costDescription ?? '',
    minGroupSize: opportunity.minGroupSize,
    maxGroupSize: opportunity.maxGroupSize,
    minNoticeDays: opportunity.minNoticeDays,
    contactViaPlatform: opportunity.contactViaPlatform,
    venueName: opportunity.venueName ?? '',
    addressLine1: opportunity.addressLine1 ?? '',
    addressLine2: opportunity.addressLine2 ?? '',
    city: opportunity.city ?? '',
    postcode: opportunity.postcode ?? '',
    latitude: opportunity.latitude ?? '',
    longitude: opportunity.longitude ?? '',
    remote: opportunity.remote,
  };
}

export default function OrgEditOpportunity() {
  const { orgId = '', opportunityId = '' } = useParams<{ orgId: string; opportunityId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string>();

  const opportunityQuery = useQuery({
    queryKey: ['opportunity', opportunityId],
    queryFn: () => opportunitiesApi.get(opportunityId),
    enabled: Boolean(opportunityId),
  });

  async function handleSave(details: OpportunityDetailsRequest) {
    setSubmitting(true);
    setServerError(undefined);
    try {
      const result = await opportunitiesApi.update(opportunityId, details);
      queryClient.setQueryData(['opportunity', opportunityId], result.opportunity);
      queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'opportunities'] });
      if (result.returnedToPendingApproval) {
        showToast({
          title: 'Saved, but sent back for approval',
          description:
            'Changing material details on an approved opportunity returns it to pending approval and removes it from search until re-approved.',
          variant: 'warning',
        });
      } else {
        showToast({ title: 'Opportunity saved', variant: 'success' });
      }
      navigate(`/org/${orgId}/opportunities`);
    } catch (error) {
      setServerError(
        isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const opportunity = opportunityQuery.data;
  const warnBeforeSave =
    opportunity?.moderationStatus === 'APPROVED' || opportunity?.moderationStatus === 'NEEDS_RECONFIRMATION';

  return (
    <OrgLayout title="Edit opportunity" description={opportunity?.title}>
      {opportunityQuery.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-64" />
        </div>
      )}

      {opportunityQuery.isError && (
        <ErrorState
          description="We couldn't load this opportunity."
          onRetry={() => opportunityQuery.refetch()}
        />
      )}

      {opportunity && (
        <>
          {warnBeforeSave && (
            <Alert variant="info" className="mb-6">
              This opportunity is live. Changing material details (title, location, cost, group size and
              similar) will send it back for approval and remove it from search until it's approved again.
            </Alert>
          )}
          <OpportunityForm
            defaultValues={toFormValues(opportunity)}
            onSave={handleSave}
            submitLabel="Save changes"
            submitting={submitting}
            warnBeforeSave={warnBeforeSave}
            serverError={serverError}
          />
        </>
      )}
    </OrgLayout>
  );
}
