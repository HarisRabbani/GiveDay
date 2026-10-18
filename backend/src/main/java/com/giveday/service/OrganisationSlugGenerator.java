package com.giveday.service;

import com.giveday.repository.OrganisationRepository;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Turns an organisation name into a URL-safe, unique slug. Collisions are resolved by
 * appending {@code -2}, {@code -3} and so on until a free slug is found.
 */
@Component
public class OrganisationSlugGenerator {

    private static final Pattern NON_ALPHANUMERIC = Pattern.compile("[^a-z0-9]+");
    private static final Pattern LEADING_TRAILING_HYPHENS = Pattern.compile("^-+|-+$");

    private final OrganisationRepository organisationRepository;

    public OrganisationSlugGenerator(OrganisationRepository organisationRepository) {
        this.organisationRepository = organisationRepository;
    }

    public String generate(String name) {
        String base = slugify(name);
        String candidate = base;
        int suffix = 2;
        while (organisationRepository.existsBySlug(candidate)) {
            candidate = base + "-" + suffix;
            suffix++;
        }
        return candidate;
    }

    private String slugify(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        String hyphenated = NON_ALPHANUMERIC.matcher(lower).replaceAll("-");
        String trimmed = LEADING_TRAILING_HYPHENS.matcher(hyphenated).replaceAll("");
        return trimmed.isBlank() ? "organisation" : trimmed;
    }
}
