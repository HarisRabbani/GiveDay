package com.giveday.dto;

/**
 * Wraps the saved opportunity with a flag the UI uses to warn the caller that editing a
 * material field on an already-approved opportunity has sent it back for re-moderation.
 */
public record OpportunitySaveResponse(
        OpportunityDetailResponse opportunity,
        boolean returnedToPendingApproval) {
}
