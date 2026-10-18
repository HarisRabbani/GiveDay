package com.giveday.security;

import com.giveday.config.GiveDayProperties;
import com.giveday.repository.AppUserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.core.Ordered;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.net.URI;
import java.time.Instant;
import java.util.List;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    private final GiveDayProperties properties;
    private final ObjectMapper objectMapper;
    private final AppUserRepository userRepository;

    public SecurityConfig(GiveDayProperties properties, ObjectMapper objectMapper,
                          AppUserRepository userRepository) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.userRepository = userRepository;
    }

    /**
     * Registered ahead of Spring's {@code ForwardedHeaderFilter}, which rewrites
     * {@code getRemoteAddr()} from {@code X-Forwarded-For}. See {@link PeerAddressFilter}.
     */
    @Bean
    public FilterRegistrationBean<PeerAddressFilter> peerAddressFilter() {
        FilterRegistrationBean<PeerAddressFilter> registration =
                new FilterRegistrationBean<>(new PeerAddressFilter());
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return registration;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(properties.security().bcryptStrength());
    }

    @Bean
    public AuthenticationManager authenticationManager(UserDetailsService userDetailsService,
                                                       PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        // Report a bad password and an unknown account identically, so the login
        // endpoint cannot be used to enumerate registered email addresses.
        provider.setHideUserNotFoundExceptions(true);
        return new org.springframework.security.authentication.ProviderManager(provider);
    }

    /** Rotates the session id on login, defeating session fixation. */
    @Bean
    public SessionAuthenticationStrategy sessionAuthenticationStrategy() {
        return new ChangeSessionIdAuthenticationStrategy();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setCookieName("XSRF-TOKEN");

        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(csrf -> csrf
                    .csrfTokenRepository(csrfRepository)
                    .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler())
                    // Login and registration are the two mutating endpoints a caller
                    // can reach before holding a token; both are rate limited instead.
                    .ignoringRequestMatchers("/api/auth/login", "/api/auth/register"))
            .sessionManagement(session -> session
                    .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                    .sessionFixation(sessionFixation -> sessionFixation.changeSessionId())
                    .maximumSessions(10))
            .headers(headers -> headers
                    .frameOptions(HeadersConfigurer.FrameOptionsConfig::deny)
                    .contentTypeOptions(Customizer.withDefaults())
                    .referrerPolicy(referrer -> referrer.policy(
                            org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter
                                    .ReferrerPolicy.SAME_ORIGIN))
                    .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000)))
            .headers(headers -> {
                // Blank turns the policy off, for an operator who needs to relax it in a
                // hurry without a redeploy. Spring rejects an empty directive string, so
                // the header is simply not added in that case.
                String csp = properties.security().contentSecurityPolicy();
                if (csp != null && !csp.isBlank()) {
                    headers.contentSecurityPolicy(policy -> policy.policyDirectives(csp));
                }
            })
            .authorizeHttpRequests(auth -> auth
                    // Public reads.
                    .requestMatchers(HttpMethod.GET,
                            "/", "/index.html", "/assets/**", "/favicon.ico", "/robots.txt",
                            "/images/**", "/logo.svg", "/manifest.webmanifest").permitAll()
                    .requestMatchers(HttpMethod.GET,
                            "/api/reference/**",
                            "/api/opportunities",
                            "/api/opportunities/search",
                            "/api/opportunities/featured",
                            "/api/opportunities/by-organisation/{organisationId}",
                            "/api/opportunities/map",
                            "/api/opportunities/{id}",
                            "/api/opportunities/{id}/slots",
                            "/api/opportunities/{id}/reviews",
                            "/api/opportunity-slots/{id}",
                            "/api/organisations",
                            "/api/organisations/slug/**",
                            "/api/organisations/{id}/public",
                            "/api/organisations/{id}/reviews",
                            "/api/media/{id}/file",
                            "/api/media/{id}/thumbnail").permitAll()
                    .requestMatchers("/api/auth/**").permitAll()
                    .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                    .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                    // Administration.
                    .requestMatchers("/api/admin/**").hasRole("PLATFORM_ADMIN")
                    // Everything else under /api requires an authenticated session;
                    // per-object authorisation is enforced in the service layer.
                    .requestMatchers("/api/**").authenticated()
                    // Any other path is an SPA route and is served the React shell.
                    .anyRequest().permitAll())
            // After the session's SecurityContext is restored, so there is a principal to
            // check; before the endpoints, so a suspended session never reaches one.
            .addFilterAfter(new AccountStatusFilter(userRepository, objectMapper),
                    org.springframework.security.web.context.SecurityContextHolderFilter.class)
            .exceptionHandling(handling -> handling
                    .authenticationEntryPoint((request, response, ex) ->
                            writeProblem(response, HttpStatus.UNAUTHORIZED, "unauthenticated",
                                    "Authentication is required", request.getRequestURI()))
                    .accessDeniedHandler((request, response, ex) ->
                            writeProblem(response, HttpStatus.FORBIDDEN, "forbidden",
                                    "You do not have access to this resource", request.getRequestURI())))
            .logout(logout -> logout
                    .logoutUrl("/api/auth/logout")
                    .invalidateHttpSession(true)
                    .clearAuthentication(true)
                    .deleteCookies("GIVEDAY_SESSION")
                    .logoutSuccessHandler((request, response, authentication) ->
                            response.setStatus(HttpServletResponse.SC_NO_CONTENT)));

        return http.build();
    }

    /**
     * Production is same-origin: the React build is served by this application, so no
     * CORS configuration is required. Development origins are opt-in and never a wildcard.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        List<String> devOrigins = properties.security().devOriginList();
        if (!devOrigins.isEmpty()) {
            CorsConfiguration configuration = new CorsConfiguration();
            configuration.setAllowedOrigins(devOrigins);
            configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
            configuration.setAllowedHeaders(List.of(HttpHeaders.CONTENT_TYPE, HttpHeaders.ACCEPT,
                    "X-XSRF-TOKEN", HttpHeaders.AUTHORIZATION));
            configuration.setExposedHeaders(List.of(HttpHeaders.CONTENT_DISPOSITION));
            configuration.setAllowCredentials(true);
            configuration.setMaxAge(3600L);
            source.registerCorsConfiguration("/api/**", configuration);
        }
        return source;
    }

    private void writeProblem(HttpServletResponse response, HttpStatus status, String code,
                              String detail, String path) throws java.io.IOException {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(status.getReasonPhrase());
        problem.setProperty("code", code);
        problem.setProperty("timestamp", Instant.now().toString());
        problem.setInstance(URI.create(path));
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), problem);
    }
}
