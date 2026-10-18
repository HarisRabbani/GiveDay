package com.giveday.api;

import com.giveday.config.GiveDayProperties;
import com.giveday.dto.ChangePasswordRequest;
import com.giveday.dto.CurrentUserResponse;
import com.giveday.dto.ForgotPasswordRequest;
import com.giveday.dto.LoginRequest;
import com.giveday.dto.RegisterRequest;
import com.giveday.dto.RegisterResponse;
import com.giveday.dto.ResendVerificationRequest;
import com.giveday.dto.ResetPasswordRequest;
import com.giveday.dto.VerifyEmailRequest;
import com.giveday.security.AppUserPrincipal;
import com.giveday.security.CurrentUser;
import com.giveday.security.PeerAddressFilter;
import com.giveday.security.RateLimiter;
import com.giveday.service.AuthService;
import com.giveday.service.CurrentUserService;
import com.giveday.support.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Authentication and account recovery.
 *
 * <p>Sign-out is handled by Spring Security's logout filter at {@code POST /api/auth/logout}
 * and therefore has no method here.
 */
@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentication", description = "Registration, sign-in and account recovery")
public class AuthController {

    private final AuthService authService;
    private final AuthenticationManager authenticationManager;
    private final CurrentUser currentUser;
    private final RateLimiter rateLimiter;
    private final CurrentUserService currentUserService;
    private final GiveDayProperties properties;
    private final SecurityContextRepository securityContextRepository =
            new HttpSessionSecurityContextRepository();

    public AuthController(AuthService authService,
                          AuthenticationManager authenticationManager,
                          CurrentUser currentUser,
                          RateLimiter rateLimiter,
                          CurrentUserService currentUserService,
                          GiveDayProperties properties) {
        this.authService = authService;
        this.authenticationManager = authenticationManager;
        this.currentUser = currentUser;
        this.rateLimiter = rateLimiter;
        this.currentUserService = currentUserService;
        this.properties = properties;
    }

    /**
     * Issues the CSRF cookie. The SPA calls this once before its first mutating request.
     * The token is written by the CSRF filter as a side effect of handling the request.
     */
    @GetMapping("/csrf")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Prime the XSRF-TOKEN cookie")
    public void csrf() {
        // Intentionally empty.
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Register a volunteer account")
    public RegisterResponse register(@Valid @RequestBody RegisterRequest request,
                                     HttpServletRequest httpRequest) {
        rateLimiter.checkRegistration(clientIdentity(httpRequest));
        return authService.register(request);
    }

    @PostMapping("/login")
    @Operation(summary = "Sign in and establish a session")
    public CurrentUserResponse login(@Valid @RequestBody LoginRequest request,
                                     HttpServletRequest httpRequest,
                                     HttpServletResponse httpResponse) {
        // Limited per address and per client, so neither a single account nor a single
        // source can be used to grind through passwords.
        rateLimiter.checkLogin(request.email().toLowerCase(java.util.Locale.ROOT));
        rateLimiter.checkLogin(clientIdentity(httpRequest));

        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.email(), request.password()));
        } catch (AuthenticationException e) {
            // Deliberately identical for an unknown account, a wrong password and a
            // suspended account: no account enumeration through this endpoint.
            throw new ApiException(HttpStatus.UNAUTHORIZED, "invalid_credentials",
                    "That email address and password do not match an active account");
        }

        // Defeat session fixation. A caller that already had a session gets a new id; a
        // caller arriving without one simply gets a freshly created session, which cannot
        // have been fixed by an attacker. Calling changeSessionId() unconditionally would
        // throw for that second case, which is the common one for an API client.
        rotateSession(httpRequest);

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, httpRequest, httpResponse);

        AppUserPrincipal principal = (AppUserPrincipal) authentication.getPrincipal();
        authService.recordLogin(principal.getId());
        return currentUserService.describe(principal.getId());
    }

    @GetMapping("/me")
    @Operation(summary = "The signed-in user")
    public CurrentUserResponse me() {
        return currentUserService.describe(currentUser.requireId());
    }

    @PostMapping("/verify-email")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Confirm an email address using the emailed token")
    public void verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {
        authService.verifyEmail(request.token());
    }

    @PostMapping("/resend-verification")
    @Operation(summary = "Send a fresh verification email")
    public ResponseEntity<Void> resendVerification(@Valid @RequestBody ResendVerificationRequest request,
                                                   HttpServletRequest httpRequest) {
        rateLimiter.checkPasswordReset(clientIdentity(httpRequest));
        rateLimiter.checkPasswordReset(request.email().toLowerCase(java.util.Locale.ROOT));
        authService.resendVerification(request.email());
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/forgot-password")
    @Operation(summary = "Start password recovery")
    public ResponseEntity<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request,
                                               HttpServletRequest httpRequest) {
        rateLimiter.checkPasswordReset(clientIdentity(httpRequest));
        rateLimiter.checkPasswordReset(request.email().toLowerCase(java.util.Locale.ROOT));
        authService.forgotPassword(request.email());
        // Always 202, whether or not the address is registered.
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Set a new password using the emailed token")
    public void resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request.token(), request.newPassword());
    }

    @PostMapping("/change-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Change the signed-in user's password")
    public void changePassword(@Valid @RequestBody ChangePasswordRequest request,
                               HttpServletRequest httpRequest) {
        authService.changePassword(currentUser.requireId(), request.currentPassword(), request.newPassword());
        // A password change should not leave the old session usable elsewhere.
        rotateSession(httpRequest);
    }


    /**
     * Gives the caller a session id that an attacker cannot have planted.
     *
     * <p>{@code changeSessionId()} throws when there is no session yet, which is the normal
     * case for a client that has just arrived, so a missing session is created instead.
     */
    private void rotateSession(HttpServletRequest request) {
        if (request.getSession(false) == null) {
            request.getSession(true);
            return;
        }
        request.changeSessionId();
    }

    /**
     * Identifies the caller for rate limiting.
     *
     * <p>{@code X-Forwarded-For} is believed only when the immediate peer is one of the
     * configured trusted proxies. Any client can set that header, so honouring it
     * unconditionally would let a caller mint a fresh rate-limit bucket per request and
     * walk straight through the registration, password-reset and per-IP login limits.
     * With no trusted proxy configured - the default, and what the single-container
     * deployment actually looks like - the socket address is used.
     */
    private String clientIdentity(HttpServletRequest request) {
        // The true socket peer, recorded by PeerAddressFilter before Spring's
        // ForwardedHeaderFilter rewrites getRemoteAddr() from X-Forwarded-For. Reading
        // getRemoteAddr() here would read the forged value and trust it against itself.
        String peer = PeerAddressFilter.peerAddressOf(request);
        if (!properties.security().trustedProxyList().contains(peer)) {
            return peer;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            int comma = forwarded.indexOf(',');
            return (comma > 0 ? forwarded.substring(0, comma) : forwarded).trim();
        }
        return peer;
    }
}
