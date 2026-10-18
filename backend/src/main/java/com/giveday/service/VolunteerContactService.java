package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.Invitation;
import com.giveday.domain.InvitationStatus;
import com.giveday.domain.VolunteerProfile;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Whether an organisation may see a volunteer's contact email.
 *
 * <p>The whole rule lives in one place on purpose. GiveDay's default is that organisations
 * reach volunteers through internal messaging and never see an email address — that is why
 * {@code VolunteerSummaryDto} carries only a display name, everywhere it appears. This
 * service is the single, deliberate exception, and keeping it in one method means the
 * conditions can be read, tested and changed without hunting through mappers.
 *
 * <p>Three things must all be true:
 *
 * <ol>
 *   <li>the caller is a member of the organisation asking;</li>
 *   <li>that organisation has an invitation this volunteer <b>accepted</b> — a volunteer who
 *       ignored or declined an approach has not agreed to anything;</li>
 *   <li>the volunteer turned {@code shareContactWithVerified} on themselves.</li>
 * </ol>
 *
 * <p>A volunteer's postal address is never returned by this or anything else — the email is
 * the whole of what an accepted invitation unlocks.
 */
@Service
public class VolunteerContactService {

    private final InvitationRepository invitationRepository;
    private final VolunteerProfileRepository profileRepository;
    private final AppUserRepository userRepository;
    private final OrganisationAccess access;

    public VolunteerContactService(InvitationRepository invitationRepository,
                                   VolunteerProfileRepository profileRepository,
                                   AppUserRepository userRepository,
                                   OrganisationAccess access) {
        this.invitationRepository = invitationRepository;
        this.profileRepository = profileRepository;
        this.userRepository = userRepository;
        this.access = access;
    }

    /** What an organisation is allowed to see of one volunteer's contact details. */
    public record VolunteerContactResponse(UUID volunteerId, boolean shared, String email) {

        static VolunteerContactResponse withheld(UUID volunteerId) {
            return new VolunteerContactResponse(volunteerId, false, null);
        }
    }

    @Transactional(readOnly = true)
    public VolunteerContactResponse forOrganisation(UUID callerId, UUID organisationId, UUID volunteerId) {
        access.requireMember(callerId, organisationId);

        AppUser volunteer = userRepository.findById(volunteerId)
                .orElseThrow(() -> ApiException.notFound("Volunteer"));

        if (!hasAcceptedAnInvitationFrom(organisationId, volunteerId)) {
            return VolunteerContactResponse.withheld(volunteerId);
        }

        boolean shared = profileRepository.findById(volunteerId)
                .map(VolunteerProfile::isShareContactWithVerified)
                .orElse(false);

        // Reported as withheld rather than refused: the organisation is entitled to ask, and
        // "they have not shared it" is a useful answer. It carries no detail either way.
        return shared
                ? new VolunteerContactResponse(volunteerId, true, volunteer.getEmail())
                : VolunteerContactResponse.withheld(volunteerId);
    }

    private boolean hasAcceptedAnInvitationFrom(UUID organisationId, UUID volunteerId) {
        // Page through the organisation's accepted invitations rather than adding a bespoke
        // query: an organisation's accepted invitations are few, and this keeps the rule
        // readable.
        return invitationRepository
                .findForOrganisation(organisationId, InvitationStatus.ACCEPTED, PageRequest.of(0, 500))
                .getContent().stream()
                .map(Invitation::getRecipient)
                .anyMatch(recipient -> recipient.getId().equals(volunteerId));
    }
}
