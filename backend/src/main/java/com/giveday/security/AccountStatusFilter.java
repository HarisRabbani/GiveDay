package com.giveday.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.giveday.domain.AccountStatus;
import com.giveday.repository.AppUserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;

/**
 * Re-checks the signed-in account's status on every authenticated API request, and
 * refuses the request if it is no longer active.
 *
 * <p>The principal is built once, at sign-in, and then lives in the session — so
 * {@code isAccountNonLocked} is only consulted by the authentication provider and never
 * again. Without this filter, suspending someone stops them signing in again but leaves
 * any session they already hold fully usable, which is precisely the case a moderator is
 * trying to stop. Checking here rather than only in the admin service also covers a
 * status changed directly in the database, or by a second application instance.
 *
 * <p>One indexed primary-key lookup per authenticated request. The alternative — pushing
 * expiry through Spring's {@code SessionRegistry} — only reaches sessions this instance
 * knows about, so it is weaker for the same amount of work.
 */
public class AccountStatusFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(AccountStatusFilter.class);

    private final AppUserRepository userRepository;
    private final ObjectMapper objectMapper;

    public AccountStatusFilter(AppUserRepository userRepository, ObjectMapper objectMapper) {
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * The three endpoints a suspended caller still legitimately needs: reading who they
     * are (the SPA uses the status to show them the suspended notice rather than a bare
     * error), obtaining a CSRF token, and signing out. Everything else under /api is
     * checked, including the rest of /api/auth — a suspended account has no business
     * changing its password or requesting a reset.
     */
    private static final Set<String> ALWAYS_ALLOWED =
            Set.of("/api/auth/me", "/api/auth/csrf", "/api/auth/logout");

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith("/api/") || ALWAYS_ALLOWED.contains(path);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        Optional<AppUserPrincipal> principal = currentPrincipal();
        if (principal.isEmpty()) {
            chain.doFilter(request, response);
            return;
        }

        AccountStatus status = userRepository.findById(principal.get().getId())
                .map(user -> user.getStatus())
                .orElse(null);

        if (status == AccountStatus.ACTIVE) {
            chain.doFilter(request, response);
            return;
        }

        // The account was suspended, disabled or deleted while this session was open.
        //
        // The session is deliberately left intact rather than invalidated. It grants
        // nothing: every /api route except "who am I", the CSRF token and sign-out is
        // refused right here. Keeping it means /api/auth/me still identifies the caller,
        // so the SPA can send them to the suspended notice that explains what happened —
        // where destroying it would bounce them to the sign-in form, which then refuses
        // them again with a message about credentials that has nothing to do with why.
        log.info("Refusing request from account {} - status is now {}",
                principal.get().getId(), status);

        writeProblem(response, request.getRequestURI(), status);
    }

    private Optional<AppUserPrincipal> currentPrincipal() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return Optional.empty();
        }
        return authentication.getPrincipal() instanceof AppUserPrincipal appUser
                ? Optional.of(appUser)
                : Optional.empty();
    }

    private void writeProblem(HttpServletResponse response, String path, AccountStatus status)
            throws IOException {
        boolean suspended = status == AccountStatus.SUSPENDED;
        String detail = suspended
                ? "This account is suspended. Contact support if you think that is a mistake."
                : "This account is no longer active.";

        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, detail);
        problem.setTitle(HttpStatus.FORBIDDEN.getReasonPhrase());
        problem.setProperty("code", suspended ? "account_suspended" : "account_inactive");
        problem.setProperty("timestamp", Instant.now().toString());
        problem.setInstance(URI.create(path));

        response.setStatus(HttpStatus.FORBIDDEN.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), problem);
    }
}
