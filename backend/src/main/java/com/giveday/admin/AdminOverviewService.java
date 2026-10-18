package com.giveday.admin;

import com.giveday.domain.AccountStatus;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.MediaModerationStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.ReportStatus;
import com.giveday.domain.ReviewStatus;
import com.giveday.dto.AdminOverviewResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.MediaAssetRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Set;

/**
 * Platform-wide counts for the admin overview screen.
 *
 * <p>Every figure comes from a dedicated {@code count(...)} query rather than loading and
 * counting entities, so the endpoint stays cheap however large the platform grows.
 */
@Service
public class AdminOverviewService {

    private static final ZoneId UK = ZoneId.of("Europe/London");
    private static final Set<ReportStatus> OPEN_REPORT_STATUSES = Set.of(ReportStatus.OPEN, ReportStatus.INVESTIGATING);

    private final AppUserRepository userRepository;
    private final OrganisationRepository organisationRepository;
    private final OpportunityRepository opportunityRepository;
    private final AvailabilityPostRepository availabilityPostRepository;
    private final MediaAssetRepository mediaAssetRepository;
    private final ContentReportRepository contentReportRepository;
    private final BookingRepository bookingRepository;
    private final ReviewRepository reviewRepository;
    private final Clock clock;

    public AdminOverviewService(AppUserRepository userRepository,
                                OrganisationRepository organisationRepository,
                                OpportunityRepository opportunityRepository,
                                AvailabilityPostRepository availabilityPostRepository,
                                MediaAssetRepository mediaAssetRepository,
                                ContentReportRepository contentReportRepository,
                                BookingRepository bookingRepository,
                                ReviewRepository reviewRepository,
                                Clock clock) {
        this.userRepository = userRepository;
        this.organisationRepository = organisationRepository;
        this.opportunityRepository = opportunityRepository;
        this.availabilityPostRepository = availabilityPostRepository;
        this.mediaAssetRepository = mediaAssetRepository;
        this.contentReportRepository = contentReportRepository;
        this.bookingRepository = bookingRepository;
        this.reviewRepository = reviewRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AdminOverviewResponse get() {
        LocalDate today = LocalDate.now(clock.withZone(UK));
        ZonedDateTime startOfMonth = today.withDayOfMonth(1).atStartOfDay(UK);
        ZonedDateTime startOfNextMonth = startOfMonth.plusMonths(1);

        return new AdminOverviewResponse(
                userRepository.count(),
                userRepository.countByStatus(AccountStatus.ACTIVE),
                organisationRepository.count(),
                organisationRepository.countByStatus(OrganisationStatus.VERIFIED),
                organisationRepository.countByStatus(OrganisationStatus.PENDING_VERIFICATION),
                opportunityRepository.count(),
                opportunityRepository.countByModerationStatus(ModerationStatus.APPROVED),
                opportunityRepository.countByModerationStatus(ModerationStatus.PENDING_APPROVAL),
                availabilityPostRepository.countByStatus(AvailabilityPostStatus.PENDING_APPROVAL),
                mediaAssetRepository.countByModerationStatus(MediaModerationStatus.PENDING_APPROVAL),
                contentReportRepository.countByStatusIn(OPEN_REPORT_STATUSES),
                bookingRepository.countUpcomingAccepted(today),
                bookingRepository.countByRequestedAtBetween(
                        startOfMonth.toInstant(), startOfNextMonth.toInstant()),
                reviewRepository.countByStatus(ReviewStatus.PUBLISHED));
    }
}
