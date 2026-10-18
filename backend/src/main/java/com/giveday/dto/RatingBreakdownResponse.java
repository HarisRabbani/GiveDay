package com.giveday.dto;

import java.math.BigDecimal;
import java.util.Map;

/** Aggregate rating shown alongside a page of reviews: the average, count and 1-5 spread. */
public record RatingBreakdownResponse(
        BigDecimal average,
        long count,
        Map<Integer, Long> breakdown) {
}
