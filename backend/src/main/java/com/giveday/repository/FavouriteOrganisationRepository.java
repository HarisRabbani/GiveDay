package com.giveday.repository;

import com.giveday.domain.FavouriteOrganisation;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface FavouriteOrganisationRepository extends JpaRepository<FavouriteOrganisation, UUID> {

    Optional<FavouriteOrganisation> findByUserIdAndOrganisationId(UUID userId, UUID organisationId);

    boolean existsByUserIdAndOrganisationId(UUID userId, UUID organisationId);

    Page<FavouriteOrganisation> findByUserId(UUID userId, Pageable pageable);
}
