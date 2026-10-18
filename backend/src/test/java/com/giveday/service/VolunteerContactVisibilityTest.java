package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.AvailabilityPost;
import com.giveday.domain.Invitation;
import com.giveday.domain.InvitationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.VolunteerProfile;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A volunteer's email is private by default, and stays private unless they say otherwise.
 *
 * <p>The flag that controls this was stored, editable and included in the data export, but
 * nothing ever acted on it. These tests pin down what it now means, branch by branch,
 * because "a setting that does nothing" and "a setting that leaks" are both bad and only a
 * test tells them apart.
 */
@Import(TestDataFactory.class)
class VolunteerContactVisibilityTest extends AbstractPostgresTest {

    @Autowired
    private VolunteerContactService contactService;
    @Autowired
    private TestDataFactory fixtures;
    @Autowired
    private InvitationRepository invitationRepository;
    @Autowired
    private VolunteerProfileRepository profileRepository;

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@example.com";
    }

    private record Scene(Organisation organisation, AppUser staff, AppUser volunteer,
                         Opportunity opportunity, OpportunitySlot slot) {
    }

    private Scene scene(String name) {
        Organisation organisation = fixtures.verifiedOrganisation(name + " Trust");
        AppUser staff = fixtures.volunteer(unique(name + "-staff"));
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);
        AppUser volunteer = fixtures.volunteer(unique(name + "-volunteer"));
        Opportunity opportunity = fixtures.approvedOpportunity(organisation, name + " day");
        OpportunitySlot slot = fixtures.slot(opportunity, LocalDate.now().plusDays(30),
                LocalTime.of(9, 0), LocalTime.of(16, 0), 5);
        return new Scene(organisation, staff, volunteer, opportunity, slot);
    }

    /** Records an invitation from the organisation to the volunteer, in the given state. */
    private void invitation(Scene scene, InvitationStatus status) {
        AvailabilityPost post = fixtures.approvedAvailabilityPost(scene.volunteer());
        Invitation invitation = new Invitation();
        invitation.setOrganisation(scene.organisation());
        invitation.setOpportunity(scene.opportunity());
        invitation.setSlot(scene.slot());
        invitation.setAvailabilityPost(post);
        invitation.setRecipient(scene.volunteer());
        invitation.setInvitedBy(scene.staff());
        invitation.setStatus(status);
        invitation.setExpiresAt(Instant.now().plusSeconds(86_400));
        invitationRepository.saveAndFlush(invitation);
    }

    private void setSharing(AppUser volunteer, boolean share) {
        VolunteerProfile profile = profileRepository.findById(volunteer.getId()).orElseThrow();
        profile.setShareContactWithVerified(share);
        profileRepository.saveAndFlush(profile);
    }

    @Test
    @DisplayName("Sharing on, invitation accepted: the organisation sees the email")
    void sharedAfterAnAcceptedInvitation() {
        Scene scene = scene("Shared");
        setSharing(scene.volunteer(), true);
        invitation(scene, InvitationStatus.ACCEPTED);

        var contact = contactService.forOrganisation(
                scene.staff().getId(), scene.organisation().getId(), scene.volunteer().getId());

        assertThat(contact.shared()).isTrue();
        assertThat(contact.email()).isEqualTo(scene.volunteer().getEmail());
    }

    @Test
    @DisplayName("Sharing off: an accepted invitation still reveals nothing")
    void notSharedWhenTheVolunteerSaidNo() {
        Scene scene = scene("Private");
        setSharing(scene.volunteer(), false);
        invitation(scene, InvitationStatus.ACCEPTED);

        var contact = contactService.forOrganisation(
                scene.staff().getId(), scene.organisation().getId(), scene.volunteer().getId());

        assertThat(contact.shared()).isFalse();
        assertThat(contact.email()).isNull();
    }

    @Test
    @DisplayName("Sharing on, but the invitation was never accepted: nothing is revealed")
    void notSharedWithoutAnAcceptedInvitation() {
        Scene scene = scene("Pending");
        setSharing(scene.volunteer(), true);
        invitation(scene, InvitationStatus.PENDING);

        var contact = contactService.forOrganisation(
                scene.staff().getId(), scene.organisation().getId(), scene.volunteer().getId());

        assertThat(contact.shared()).isFalse();
        assertThat(contact.email()).isNull();
    }

    @Test
    @DisplayName("A declined invitation is not consent")
    void aDeclinedInvitationRevealsNothing() {
        Scene scene = scene("Declined");
        setSharing(scene.volunteer(), true);
        invitation(scene, InvitationStatus.DECLINED);

        var contact = contactService.forOrganisation(
                scene.staff().getId(), scene.organisation().getId(), scene.volunteer().getId());

        assertThat(contact.shared()).isFalse();
        assertThat(contact.email()).isNull();
    }

    @Test
    @DisplayName("Consent given to one organisation does not extend to another")
    void consentDoesNotTransferBetweenOrganisations() {
        Scene accepted = scene("Trusted");
        setSharing(accepted.volunteer(), true);
        invitation(accepted, InvitationStatus.ACCEPTED);

        // A second, unrelated organisation asks about the same volunteer.
        Organisation stranger = fixtures.verifiedOrganisation("Stranger Trust");
        AppUser strangerStaff = fixtures.volunteer(unique("stranger-staff"));
        fixtures.member(stranger, strangerStaff, OrganisationRole.ADMIN);

        var contact = contactService.forOrganisation(
                strangerStaff.getId(), stranger.getId(), accepted.volunteer().getId());

        assertThat(contact.shared()).isFalse();
        assertThat(contact.email()).isNull();
    }

    @Test
    @DisplayName("Somebody outside the organisation cannot ask at all")
    void aNonMemberCannotAsk() {
        Scene scene = scene("Outsider");
        setSharing(scene.volunteer(), true);
        invitation(scene, InvitationStatus.ACCEPTED);

        AppUser outsider = fixtures.volunteer(unique("outsider"));

        assertThatThrownBy(() -> contactService.forOrganisation(
                outsider.getId(), scene.organisation().getId(), scene.volunteer().getId()))
                .isInstanceOf(ApiException.class);
    }
}
