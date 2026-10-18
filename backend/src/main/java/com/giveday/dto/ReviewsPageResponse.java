package com.giveday.dto;

/** A page of public reviews plus the aggregate rating they are drawn from. */
public record ReviewsPageResponse(
        PageResponse<ReviewResponse> reviews,
        RatingBreakdownResponse rating) {
}
