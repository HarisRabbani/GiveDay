package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Invitation;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.InvitationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.PhysicalPreference;
import com.giveday.dto.InvitationResponse;
import com.giveday.dto.InvitationSendRequest;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The closing step of the reverse marketplace: a verified organisation inviting a
 * volunteer who published availability, and that invitation turning into a booking.
 */
@Import(TestDataFactory.class)
class InvitationIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private InvitationService invitationService;
    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private InvitationRepository invitationRepository;
    @Autowired
    private AvailabilityPostRepository postRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private com.giveday.repository.NotificationRepository notificationRepository;

    private Organisation organisation;
    private AppUser staff;
    private AppUser volunteer;
    private Opportunity opportunity;
    private OpportunitySlot slot;
    private AvailabilityPost post;

    @BeforeEach
    void setUp() {
        invitationRepository.deleteAll();
        bookingRepository.deleteAll();
        postRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        organisation = fixtures.verifiedOrganisation("Inviting Trust");
        staff = fixtures.volunteer("inviter@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);

        volunteer = fixtures.volunteer("available@example.com");
        opportunity = fixtures.approvedOpportunity(organisation, "Invited day");
        slot = fixtures.slot(opportunity, LocalDate.now().plusDays(21),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 10);
        post = approvedPost(volunteer);
    }

    @Transactional
    protected AvailabilityPost approvedPost(AppUser creator) {
        AvailabilityPost created = new AvailabilityPost();
        created.setCreator(userRepository.findById(creator.getId()).orElseThrow());
        created.setPostType(AvailabilityPostType.TEAM);
        created.setCompanyName("Meridian Analytics");
        created.setTeamName("Platform team");
        created.setVolunteerCount(4);
        created.setLocationLabel("Manchester");
        created.setPostcodeArea("M1");
        created.setLatitude(BigDecimal.valueOf(53.4808));
        created.setLongitude(BigDecimal.valueOf(-2.2426));
        created.setTravelRadiusKm(30);
        created.setAvailableFrom(LocalDate.now().plusDays(7));
        created.setAvailableTo(LocalDate.now().plusDays(60));
        created.setEarliestStartTime(LocalTime.of(9, 0));
        created.setLatestFinishTime(LocalTime.of(17, 0));
        created.setBudgetPreference(BudgetPreference.FREE_ONLY);
        created.setEnvironmentPreference(EnvironmentPreference.ANY);
        created.setPhysicalPreference(PhysicalPreference.ANY);
        created.setContactPreference(ContactPreference.PLATFORM);
        created.setIntroduction("Team of four keen to help.");
        created.setExpiresAt(LocalDate.now().plusDays(90));
        created.setStatus(AvailabilityPostStatus.APPROVED);
        created.getWeekdays().addAll(java.util.List.of(1, 2, 3, 4, 5));
        return postRepository.save(created);
    }

    private InvitationSendRequest request(java.util.UUID slotId) {
        return new InvitationSendRequest(organisation.getId(), opportunity.getId(), post.getId(),
                slotId, "We think your team would be a great fit.");
    }

    @Test
    @DisplayName("A verified organisation can invite a volunteer who published availability")
    void sendInvitation() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));

        assertThat(sent.status()).isEqualTo(InvitationStatus.PENDING);
        assertThat(sent.recipient().id()).isEqualTo(volunteer.getId());
        assertThat(sent.organisation().id()).isEqualTo(organisation.getId());
        assertThat(sent.expiresAt()).isNotNull();

        // The recipient sees it.
        assertThat(invitationService.listForRecipient(volunteer.getId(), null,
                org.springframework.data.domain.PageRequest.of(0, 10)).totalItems()).isEqualTo(1);
    }

    @Test
    @DisplayName("An unverified organisation cannot invite anybody")
    void unverifiedOrganisationCannotInvite() {
        Organisation unverified = fixtures.organisation("Unverified Trust",
                OrganisationStatus.PENDING_VERIFICATION, 53.48, -2.24, "Manchester");
        AppUser theirStaff = fixtures.volunteer("unverified-staff@example.com");
        fixtures.member(unverified, theirStaff, OrganisationRole.ADMIN);
        Opportunity theirOpportunity = fixtures.approvedOpportunity(unverified, "Their day");

        assertThatThrownBy(() -> invitationService.send(theirStaff.getId(),
                new InvitationSendRequest(unverified.getId(), theirOpportunity.getId(),
                        post.getId(), null, "Hello")))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("verified");
    }

    @Test
    @DisplayName("Only the recipient can respond to an invitation")
    void onlyRecipientCanRespond() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));
        AppUser stranger = fixtures.volunteer("stranger-inv@example.com");

        assertThatThrownBy(() -> invitationService.accept(stranger.getId(), sent.id()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not addressed to you");
        assertThatThrownBy(() -> invitationService.decline(stranger.getId(), sent.id()))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("Accepting an invitation that names a date creates a booking request")
    void acceptingWithASlotCreatesABooking() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(slot.getId()));

        InvitationResponse accepted = invitationService.accept(volunteer.getId(), sent.id());

        assertThat(accepted.status()).isEqualTo(InvitationStatus.ACCEPTED);
        assertThat(accepted.respondedAt()).isNotNull();
        assertThat(accepted.bookingId()).isNotNull();

        // The booking is a normal request the organisation still has to confirm, so
        // capacity is handled in exactly one place.
        var booking = bookingRepository.findById(accepted.bookingId()).orElseThrow();
        assertThat(booking.getStatus()).isEqualTo(com.giveday.domain.BookingStatus.REQUESTED);
        assertThat(booking.getOrganiser().getId()).isEqualTo(volunteer.getId());
        assertThat(booking.getPartySize()).isEqualTo(4);
        assertThat(booking.getCompanyName()).isEqualTo("Meridian Analytics");
    }

    @Test
    @DisplayName("Declining records the response and leaves no booking")
    void declining() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(slot.getId()));
        InvitationResponse declined = invitationService.decline(volunteer.getId(), sent.id());

        assertThat(declined.status()).isEqualTo(InvitationStatus.DECLINED);
        assertThat(bookingRepository.count()).isZero();
    }

    @Test
    @DisplayName("An invitation cannot be answered twice")
    void cannotRespondTwice() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));
        invitationService.decline(volunteer.getId(), sent.id());

        assertThatThrownBy(() -> invitationService.accept(volunteer.getId(), sent.id()))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("already been answered");
    }

    @Test
    @DisplayName("Duplicate pending invitations to the same volunteer are refused")
    void noDuplicatePendingInvitations() {
        invitationService.send(staff.getId(), request(null));

        assertThatThrownBy(() -> invitationService.send(staff.getId(), request(null)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("already have a pending invitation");
    }

    @Test
    @DisplayName("A post that is not approved cannot be invited")
    void cannotInviteAnUnapprovedPost() {
        setPostStatus(post.getId(), AvailabilityPostStatus.PENDING_APPROVAL);

        assertThatThrownBy(() -> invitationService.send(staff.getId(), request(null)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not open to invitations");
    }

    @Test
    @DisplayName("The organisation can withdraw a pending invitation")
    void withdraw() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));
        InvitationResponse withdrawn = invitationService.withdraw(staff.getId(), sent.id());

        assertThat(withdrawn.status()).isEqualTo(InvitationStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("Expiry moves unanswered invitations out of the pending list")
    void expiry() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));
        backdateExpiry(sent.id());

        invitationService.expireOverdueInvitations();

        assertThat(invitationRepository.findById(sent.id()).orElseThrow().getStatus())
                .isEqualTo(InvitationStatus.EXPIRED);
    }

    @Transactional
    protected void setPostStatus(java.util.UUID postId, AvailabilityPostStatus status) {
        AvailabilityPost managed = postRepository.findById(postId).orElseThrow();
        managed.setStatus(status);
        postRepository.save(managed);
    }

    @Transactional
    protected void backdateExpiry(java.util.UUID invitationId) {
        var invitation = invitationRepository.findById(invitationId).orElseThrow();
        invitation.setExpiresAt(java.time.Instant.now().minusSeconds(3600));
        invitationRepository.save(invitation);
    }

    @Test
    @DisplayName("When an invitation expires, both sides are told")
    void expiryNotifiesBothSides() {
        InvitationResponse sent = invitationService.send(staff.getId(), request(null));

        // Age the invitation past its expiry rather than waiting for the TTL to pass.
        Invitation invitation = invitationRepository.findById(sent.id()).orElseThrow();
        invitation.setExpiresAt(Instant.now().minusSeconds(60));
        invitationRepository.saveAndFlush(invitation);

        invitationService.expireOverdueInvitations();

        assertThat(invitationRepository.findById(sent.id()).orElseThrow().getStatus())
                .isEqualTo(InvitationStatus.EXPIRED);

        // An invitation that lapses in silence leaves the organisation still expecting an
        // answer and the volunteer unaware the offer closed, so both must hear about it.
        assertThat(notificationsFor(volunteer.getId())).contains("INVITATION_EXPIRED");
        assertThat(notificationsFor(staff.getId())).contains("INVITATION_EXPIRED");
    }

    private String notificationsFor(java.util.UUID userId) {
        return notificationRepository
                .findByUserIdOrderByCreatedAtDesc(userId,
                        org.springframework.data.domain.PageRequest.of(0, 20))
                .getContent().stream()
                .map(com.giveday.domain.Notification::getType)
                .reduce("", (a, b) -> a + " " + b);
    }
}
