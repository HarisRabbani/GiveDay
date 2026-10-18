package com.giveday.repository;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.PlatformRole;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface AppUserRepository extends JpaRepository<AppUser, UUID> {

    // Mirrors the case-insensitive uniqueness enforced by ux_app_user_email_lower.
    Optional<AppUser> findByEmailIgnoreCase(String email);

    long countByStatus(AccountStatus status);

    @Query("select (count(u) > 0) from AppUser u join u.platformRoles r where r = :role")
    boolean existsByPlatformRole(@Param("role") PlatformRole role);

    @Query("select count(u) from AppUser u join u.platformRoles r where r = :role")
    long countByPlatformRole(@Param("role") PlatformRole role);

    @Query("""
            select u from AppUser u
            where lower(u.email) like lower(concat('%', :query, '%'))
               or lower(u.displayName) like lower(concat('%', :query, '%'))
            """)
    Page<AppUser> searchByEmailOrDisplayName(@Param("query") String query, Pageable pageable);

    /** The admin user search: an optional text query over email/display name, and an optional status filter. */
    @Query("""
            select u from AppUser u
            where (:status is null or u.status = :status)
              and (cast(:q as String) is null
                   or lower(u.email) like lower(concat('%', cast(:q as String), '%'))
                   or lower(u.displayName) like lower(concat('%', cast(:q as String), '%')))
            """)
    Page<AppUser> searchForAdmin(@Param("q") String q, @Param("status") AccountStatus status, Pageable pageable);
}
