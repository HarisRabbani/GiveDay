package com.giveday.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.CsrfTokenRequestHandler;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.util.StringUtils;

import java.util.function.Supplier;

/**
 * CSRF handling for a cookie-based single page application.
 *
 * <p>The token is rendered into the {@code XSRF-TOKEN} cookie in its raw form so the
 * React client can read it and echo it back in the {@code X-XSRF-TOKEN} header. When a
 * token instead arrives as a form parameter the BREACH-protected (XOR masked) form is
 * used, which is what Spring Security's default handler expects.
 */
final class SpaCsrfTokenRequestHandler implements CsrfTokenRequestHandler {

    private final CsrfTokenRequestHandler plain = new CsrfTokenRequestAttributeHandler();
    private final CsrfTokenRequestHandler xor = new XorCsrfTokenRequestAttributeHandler();

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, Supplier<CsrfToken> csrfToken) {
        // Always render through the XOR handler so the value persisted to the cookie is
        // the masked token, then resolve it below according to how the client sent it.
        xor.handle(request, response, csrfToken);
        // Force the deferred token to be loaded, which is what actually writes the cookie.
        csrfToken.get();
    }

    @Override
    public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken csrfToken) {
        String headerValue = request.getHeader(csrfToken.getHeaderName());
        // A header carries the raw cookie value; a form field carries the masked value.
        return StringUtils.hasText(headerValue)
                ? plain.resolveCsrfTokenValue(request, csrfToken)
                : xor.resolveCsrfTokenValue(request, csrfToken);
    }
}
