package com.giveday.admin;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.AppUser;
import com.giveday.domain.PlatformRole;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.OrganisationMember;
import com.giveday.dto.AdminUserDetailResponse;
import com.giveday.dto.AdminUserOrganisationRef;
import com.giveday.dto.AdminUserSummaryResponse;
import com.giveday.dto.PageResponse;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;
import java.util.UUID;

/** Searching, viewing and suspending or reactivating platform accounts. */
@Service
public class AdminUserService {

    private final AppUserRepository userRepository;
    private final OrganisationMemberRepository memberRepository;
    private final BookingRepository bookingRepository;
    private final OpportunityRepository opportunityRepository;
    private final ContentReportRepository contentReportRepository;
    private final ModerationAudit moderationAudit;
    private final NotificationDispatcher notifications;

    public AdminUserService(AppUserRepository userRepository,
                            OrganisationMemberRepository memberRepository,
                            BookingRepository bookingRepository,
                            OpportunityRepository opportunityRepository,
                            ContentReportRepository contentReportRepository,
                            ModerationAudit moderationAudit,
                            NotificationDispatcher notifications) {
        this.userRepository = userRepository;
        this.memberRepository = memberRepository;
        this.bookingRepository = bookingRepository;
        this.opportunityRepository = opportunityRepository;
        this.contentReportRepository = contentReportRepository;
        this.moderationAudit = moderationAudit;
        this.notifications = notifications;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminUserSummaryResponse> search(String q, AccountStatus status, Pageable pageable) {
        String trimmed = (q == null || q.isBlank()) ? null : q.trim();
        Page<AppUser> page = userRepository.searchForAdmin(trimmed, status, pageable);
        return PageResponse.of(page, this::toSummary);
    }

    @Transactional(readOnly = true)
    public AdminUserDetailResponse get(UUID userId) {
        return toDetail(require(userId));
    }

    @Transactional
    public AdminUserDetailResponse suspend(UUID adminUserId, UUID userId, String reason) {
        ModerationReasonPolicy.require(ModerationActionType.SUSPEND, reason);
        if (adminUserId.equals(userId)) {
            throw ApiException.conflict("user.cannot_suspend_self", "You cannot suspend your own account");
        }
        AppUser user = require(userId);
        AccountStatus previous = user.getStatus();
        user.setStatus(AccountStatus.SUSPENDED);

        moderationAudit.record(adminUserId, "USER", userId, ModerationActionType.SUSPEND,
                previous.name(), AccountStatus.SUSPENDED.name(), reason);
        notifications.dispatch(new NotificationDispatcher.Request(userId, NotificationType.ACCOUNT_SUSPENDED,
                "Your account has been suspended", reason, null, "USER", userId));

        return toDetail(user);
    }

    /**
     * Grants or revokes a platform role.
     *
     * <p>Two safeguards, because this is the one action that can lock everybody out of the
     * administration area: an administrator cannot revoke their own {@code PLATFORM_ADMIN}
     * role, and the last remaining administrator's cannot be revoked by anyone. The first
     * catches the common slip; the second catches the case where two administrators demote
     * each other.
     */
    @Transactional
    public AdminUserDetailResponse changeRole(UUID adminUserId, UUID userId,
                                              PlatformRole role, boolean grant, String reason) {
        AppUser user = require(userId);
        Set<PlatformRole> roles = user.getPlatformRoles();
        boolean held = roles.contains(role);

        if (grant == held) {
            // Nothing to do. Reported rather than silently accepted, so an administrator is
            // never left believing they changed something they did not.
            throw ApiException.conflict("user.role_unchanged",
                    grant ? "That account already has this role" : "That account does not have this role");
        }

        if (!grant && role == PlatformRole.PLATFORM_ADMIN) {
            if (adminUserId.equals(userId)) {
                throw ApiException.conflict("user.cannot_demote_self",
                        "You cannot remove your own administrator role");
            }
            if (userRepository.countByPlatformRole(PlatformRole.PLATFORM_ADMIN) <= 1) {
                throw ApiException.conflict("user.last_admin",
                        "The platform must keep at least one administrator");
            }
        }

        if (grant) {
            roles.add(role);
        } else {
            roles.remove(role);
        }

        moderationAudit.record(adminUserId, "USER", userId,
                grant ? ModerationActionType.GRANT_ROLE : ModerationActionType.REVOKE_ROLE,
                held ? role.name() : null, grant ? role.name() : null, reason);

        return toDetail(user);
    }

    @Transactional
    public AdminUserDetailResponse reactivate(UUID adminUserId, UUID userId, String reason) {
        AppUser user = require(userId);
        AccountStatus previous = user.getStatus();
        user.setStatus(AccountStatus.ACTIVE);

        moderationAudit.record(adminUserId, "USER", userId, ModerationActionType.RESTORE,
                previous.name(), AccountStatus.ACTIVE.name(), reason);
        notifications.dispatch(new NotificationDispatcher.Request(userId, NotificationType.ACCOUNT_REACTIVATED,
                "Your account has been reactivated", reason, null, "USER", userId));

        return toDetail(user);
    }

    private AdminUserSummaryResponse toSummary(AppUser user) {
        return new AdminUserSummaryResponse(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getStatus(),
                // Copied, not passed through: the entity's collection is lazy and Jackson
                // serialises the response after this transaction has already closed.
                java.util.Set.copyOf(user.getPlatformRoles()),
                user.getCreatedAt(),
                user.getLastLoginAt());
    }

    private AdminUserDetailResponse toDetail(AppUser user) {
        java.util.List<AdminUserOrganisationRef> organisations = memberRepository.findByUserId(user.getId())
                .stream()
                .map(this::toOrganisationRef)
                .toList();

        return new AdminUserDetailResponse(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getTelephone(),
                user.isEmailVerified(),
                user.getStatus(),
                java.util.Set.copyOf(user.getPlatformRoles()),
                organisations,
                bookingRepository.countByOrganiserId(user.getId()),
                opportunityRepository.countByCreatedById(user.getId()),
                contentReportRepository.countByReporterId(user.getId()),
                user.getCreatedAt(),
                user.getLastLoginAt());
    }

    private AdminUserOrganisationRef toOrganisationRef(OrganisationMember member) {
        return new AdminUserOrganisationRef(
                member.getOrganisation().getId(),
                member.getOrganisation().getName(),
                member.getOrgRole(),
                member.getStatus());
    }

    private AppUser require(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));
    }
}
