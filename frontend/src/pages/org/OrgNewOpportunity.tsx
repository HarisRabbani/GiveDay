import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isApiError } from '../../api/errors';
import { opportunitiesApi, type OpportunityDetailsRequest } from '../../api/opportunities';
import { useToast } from '../../components/ui/Toast';
import { FRESH_OPPORTUNITY_DEFAULTS, OpportunityForm } from './OpportunityForm';
import { OrgLayout } from './OrgLayout';

export default function OrgNewOpportunity() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string>();

  async function handleSave(details: OpportunityDetailsRequest) {
    setSubmitting(true);
    setServerError(undefined);
    try {
      const saved = await opportunitiesApi.create(orgId, details);
      showToast({ title: 'Opportunity created as a draft', variant: 'success' });
      navigate(`/org/${orgId}/opportunities/${saved.opportunity.id}/edit`);
    } catch (error) {
      setServerError(
        isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OrgLayout
      title="New opportunity"
      description="Saved as a draft first — you can submit it for approval once it's ready and has at least one date."
    >
      <OpportunityForm
        defaultValues={FRESH_OPPORTUNITY_DEFAULTS}
        onSave={handleSave}
        submitLabel="Create opportunity"
        submitting={submitting}
        serverError={serverError}
      />
    </OrgLayout>
  );
}
