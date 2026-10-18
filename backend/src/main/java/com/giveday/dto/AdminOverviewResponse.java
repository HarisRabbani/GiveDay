package com.giveday.dto;

/** Platform-wide counts for the admin landing page. Every field is a dedicated count query. */
public record AdminOverviewResponse(
        long totalUsers,
        long activeUsers,
        long totalOrganisations,
        long verifiedOrganisations,
        long organisationsPendingVerification,
        long totalOpportunities,
        long approvedOpportunities,
        long opportunitiesPendingApproval,
        long availabilityPostsPendingApproval,
        long mediaPendingApproval,
        long openReports,
        long upcomingBookings,
        long bookingsThisMonth,
        long reviewsPublished) {
}
