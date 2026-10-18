package com.giveday.repository;

import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface OrganisationRepository extends JpaRepository<Organisation, UUID> {

    Optional<Organisation> findBySlug(String slug);

    boolean existsBySlug(String slug);

    long countByStatus(OrganisationStatus status);

    @Query("""
            select o from Organisation o
            where o.status = :status
              and (cast(:q as String) is null
                   or lower(o.name) like lower(concat('%', cast(:q as String), '%'))
                   or lower(o.city) like lower(concat('%', cast(:q as String), '%')))
            """)
    Page<Organisation> searchByStatus(@Param("status") OrganisationStatus status, @Param("q") String q,
                                      Pageable pageable);
}
