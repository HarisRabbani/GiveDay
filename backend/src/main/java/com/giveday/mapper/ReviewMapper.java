package com.giveday.mapper;

import com.giveday.domain.Review;
import com.giveday.dto.RatingBreakdownResponse;
import com.giveday.dto.ReviewResponse;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Turns review entities into API responses. */
@Component
public class ReviewMapper {

    public ReviewResponse toResponse(Review review) {
        return new ReviewResponse(
                review.getId(),
                review.getBooking().getId(),
                review.getBooking().getReference(),
                review.getDirection(),
                review.getAuthor().getId(),
                review.getAuthor().getDisplayName(),
                review.getOrganisation().getId(),
                review.getOrganisation().getName(),
                review.getOpportunity().getId(),
                review.getOpportunity().getTitle(),
                review.getSubject() == null ? null : review.getSubject().getId(),
                review.getSubject() == null ? null : review.getSubject().getDisplayName(),
                review.getOverallRating(),
                review.getCommunicationRating(),
                review.getOrganisationRating(),
                review.getAccuracyRating(),
                review.getReliabilityRating(),
                review.getPreparednessRating(),
                review.getComment(),
                review.getStatus(),
                review.getCreatedAt());
    }

    /**
     * @param ratingRow    the single {@code [average, count]} row from an aggregate query
     * @param breakdownRows the {@code [rating, count]} rows grouped by star value
     */
    public RatingBreakdownResponse toBreakdown(List<Object[]> ratingRow, List<Object[]> breakdownRows) {
        double average = 0;
        long count = 0;
        if (!ratingRow.isEmpty()) {
            Object[] row = ratingRow.get(0);
            average = ((Number) row[0]).doubleValue();
            count = ((Number) row[1]).longValue();
        }

        Map<Integer, Long> breakdown = new LinkedHashMap<>();
        for (int star = 1; star <= 5; star++) {
            breakdown.put(star, 0L);
        }
        for (Object[] row : breakdownRows) {
            breakdown.put(((Number) row[0]).intValue(), ((Number) row[1]).longValue());
        }

        BigDecimal roundedAverage = count == 0 ? null
                : BigDecimal.valueOf(average).setScale(2, RoundingMode.HALF_UP);
        return new RatingBreakdownResponse(roundedAverage, count, breakdown);
    }
}
