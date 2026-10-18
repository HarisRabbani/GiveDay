package com.giveday.api;

import com.giveday.dto.NotificationPreferencesResponse;
import com.giveday.dto.NotificationPreferencesUpdateRequest;
import com.giveday.dto.VolunteerProfileResponse;
import com.giveday.dto.VolunteerProfileUpdateRequest;
import com.giveday.security.CurrentUser;
import com.giveday.service.UserDataExportService;
import com.giveday.service.VolunteerProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * The signed-in volunteer's own profile, preferences and data rights.
 */
@RestController
@RequestMapping("/api/profile")
@Tag(name = "Profile", description = "Volunteer profile, notification preferences and data rights")
public class ProfileController {

    private final VolunteerProfileService profileService;
    private final UserDataExportService exportService;
    private final CurrentUser currentUser;

    public ProfileController(VolunteerProfileService profileService,
                             UserDataExportService exportService,
                             CurrentUser currentUser) {
        this.profileService = profileService;
        this.exportService = exportService;
        this.currentUser = currentUser;
    }

    @GetMapping
    @Operation(summary = "The caller's profile")
    public VolunteerProfileResponse get() {
        return profileService.get(currentUser.requireId());
    }

    @PutMapping
    @Operation(summary = "Update the caller's profile")
    public VolunteerProfileResponse update(@Valid @RequestBody VolunteerProfileUpdateRequest request) {
        return profileService.update(currentUser.requireId(), request);
    }

    @GetMapping("/notification-preferences")
    @Operation(summary = "Email notification preferences")
    public NotificationPreferencesResponse preferences() {
        return profileService.getPreferences(currentUser.requireId());
    }

    @PutMapping("/notification-preferences")
    @Operation(summary = "Update email notification preferences")
    public NotificationPreferencesResponse updatePreferences(
            @Valid @RequestBody NotificationPreferencesUpdateRequest request) {
        return profileService.updatePreferences(currentUser.requireId(), request);
    }

    @GetMapping("/export")
    @Operation(summary = "Download everything GiveDay holds about the caller")
    public ResponseEntity<Object> export() {
        Object export = exportService.export(currentUser.requireId());
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"giveday-my-data.json\"")
                .body(export);
    }

    /**
     * Closes the account.
     *
     * <p>The record is anonymised rather than deleted so that the bookings organisations
     * relied on, and the moderation audit trail, stay coherent. The session is ended
     * immediately.
     */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Close and anonymise the caller's account")
    public void deleteAccount(HttpServletRequest request) {
        UUID userId = currentUser.requireId();
        profileService.deleteAccount(userId);

        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }
}
