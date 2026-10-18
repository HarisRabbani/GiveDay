package com.giveday.repository;

import com.giveday.domain.OrganisationImage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OrganisationImageRepository extends JpaRepository<OrganisationImage, UUID> {

    List<OrganisationImage> findByOrganisationIdOrderBySortOrderAsc(UUID organisationId);

    Optional<OrganisationImage> findByIdAndOrganisationId(UUID id, UUID organisationId);

    boolean existsByOrganisationIdAndMediaId(UUID organisationId, UUID mediaId);
}
