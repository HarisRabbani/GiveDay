package com.giveday.search;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Resolves a typed location such as "Manchester", "M1 4BT" or "BS" to approximate
 * coordinates.
 *
 * <p>Backed by a small bundled gazetteer rather than an external geocoding service, which
 * keeps search working offline and avoids a third-party dependency and its rate limits.
 * The coordinates are town-centre approximations used only to centre a radius search.
 */
@Component
public class UkLocationGazetteer {

    private static final Logger log = LoggerFactory.getLogger(UkLocationGazetteer.class);

    /** A resolved location: the matched place name and its approximate centre. */
    public record Resolved(String name, double latitude, double longitude) {
    }

    private record Entry(String name, String postcodeArea, double latitude, double longitude) {
    }

    private final Map<String, Entry> byName = new HashMap<>();
    private final Map<String, Entry> byPostcodeArea = new HashMap<>();
    private final List<Entry> entries = new ArrayList<>();

    public UkLocationGazetteer() {
        load();
    }

    /**
     * Resolves free text to coordinates.
     *
     * <p>Tried in order: exact place name, full/partial postcode (its letter prefix),
     * then a prefix match on place name. Returns empty when nothing matches, in which
     * case callers should search without a distance filter rather than return nothing.
     */
    public Optional<Resolved> resolve(String query) {
        if (query == null || query.isBlank()) {
            return Optional.empty();
        }
        String trimmed = query.trim();
        String normalisedName = normalise(trimmed);

        Entry exact = byName.get(normalisedName);
        if (exact != null) {
            return Optional.of(toResolved(exact));
        }

        Optional<String> area = postcodeArea(trimmed);
        if (area.isPresent()) {
            Entry byArea = byPostcodeArea.get(area.get());
            if (byArea != null) {
                return Optional.of(toResolved(byArea));
            }
        }

        // Fall back to a prefix match so "Newcastle" finds "Newcastle upon Tyne".
        return entries.stream()
                .filter(entry -> normalise(entry.name()).startsWith(normalisedName))
                .findFirst()
                .map(this::toResolved);
    }

    /**
     * Extracts the letter prefix of a UK postcode: the leading one or two letters of an
     * outward code, for example "M" from "M1 4BT" and "BS" from "bs16".
     */
    Optional<String> postcodeArea(String value) {
        String compact = value.replace(" ", "").toUpperCase(Locale.ROOT);
        if (compact.isEmpty() || !Character.isLetter(compact.charAt(0))) {
            return Optional.empty();
        }
        int letters = 0;
        while (letters < compact.length() && letters < 2 && Character.isLetter(compact.charAt(letters))) {
            letters++;
        }
        // A bare word with no digit after the letters is a place name, not a postcode,
        // unless it is exactly the one or two letters of an area code.
        boolean followedByDigit = compact.length() > letters && Character.isDigit(compact.charAt(letters));
        if (!followedByDigit && compact.length() != letters) {
            return Optional.empty();
        }
        return Optional.of(compact.substring(0, letters));
    }

    private Resolved toResolved(Entry entry) {
        return new Resolved(entry.name(), entry.latitude(), entry.longitude());
    }

    private void load() {
        ClassPathResource resource = new ClassPathResource("uk-locations.csv");
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank() || line.startsWith("#")) {
                    continue;
                }
                String[] parts = line.split(",", -1);
                if (parts.length < 4) {
                    continue;
                }
                try {
                    Entry entry = new Entry(parts[0].trim(), parts[1].trim().toUpperCase(Locale.ROOT),
                            Double.parseDouble(parts[2].trim()), Double.parseDouble(parts[3].trim()));
                    entries.add(entry);
                    byName.putIfAbsent(normalise(entry.name()), entry);
                    if (!entry.postcodeArea().isEmpty()) {
                        // First entry wins, so an area maps to its principal town.
                        byPostcodeArea.putIfAbsent(entry.postcodeArea(), entry);
                    }
                } catch (NumberFormatException e) {
                    log.warn("Skipping malformed gazetteer line");
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("Unable to load the UK location gazetteer", e);
        }
        log.info("Loaded {} UK locations covering {} postcode areas", entries.size(), byPostcodeArea.size());
    }

    private String normalise(String value) {
        return value.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", "").trim();
    }
}
