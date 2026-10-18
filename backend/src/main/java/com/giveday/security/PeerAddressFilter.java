package com.giveday.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Records the real socket peer address before anything can rewrite it.
 *
 * <p>{@code server.forward-headers-strategy: framework} is set, because redirect URLs and
 * secure cookies have to be correct behind a proxy. That registers Spring's
 * {@code ForwardedHeaderFilter}, which rewrites the request so {@code getRemoteAddr()}
 * returns whatever {@code X-Forwarded-For} said. Downstream code therefore cannot tell
 * the true peer from a forged header — which silently defeats any attempt to decide
 * whether that header should be believed in the first place.
 *
 * <p>This filter runs ahead of it and stashes the untouched value, so
 * {@code AuthController#clientIdentity} can ask "who is actually connected to me?" and
 * only then decide whether to trust what they claim. Spring Boot orders
 * {@code ForwardedHeaderFilter} at {@code HIGHEST_PRECEDENCE + 30}, so highest precedence
 * here is comfortably in front of it.
 */
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PeerAddressFilter extends OncePerRequestFilter {

    /** Request attribute holding the socket peer address, before any forwarding headers. */
    public static final String PEER_ADDRESS_ATTRIBUTE = PeerAddressFilter.class.getName() + ".peer";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        request.setAttribute(PEER_ADDRESS_ATTRIBUTE, request.getRemoteAddr());
        chain.doFilter(request, response);
    }

    /**
     * The true peer address for this request, falling back to {@code getRemoteAddr()} if
     * the filter is not in the chain — in a slice test, for instance.
     */
    public static String peerAddressOf(HttpServletRequest request) {
        Object recorded = request.getAttribute(PEER_ADDRESS_ATTRIBUTE);
        return recorded instanceof String peer ? peer : request.getRemoteAddr();
    }
}
