package com.giveday.dto;

import com.giveday.domain.CostType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** A lightweight map pin. Deliberately smaller than a card so a map can show many. */
public record OpportunityMapPinResponse(
        UUID id,
        String title,
        String organisationName,
        BigDecimal latitude,
        BigDecimal longitude,
        LocalDate nextDate,
        CostType costType) {
}
