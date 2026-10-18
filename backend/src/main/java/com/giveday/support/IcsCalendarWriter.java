package com.giveday.support;

import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Builds RFC 5545 calendar files for accepted bookings.
 *
 * <p>Hand-written rather than pulling in a calendar library: the single VEVENT GiveDay
 * needs is a small, well-specified format, and the escaping and line folding rules are
 * the only subtlety. Times are written in UTC, which every major calendar client accepts.
 */
@Component
public class IcsCalendarWriter {

    private static final DateTimeFormatter UTC_STAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'");
    private static final ZoneId UK = ZoneId.of("Europe/London");
    private static final String CRLF = "\r\n";

    /** Everything a calendar entry needs about one accepted booking. */
    public record CalendarEvent(
            String bookingReference,
            String opportunityTitle,
            String organisationName,
            String location,
            String description,
            LocalDate date,
            LocalTime startTime,
            LocalTime endTime,
            String url) {
    }

    public byte[] write(CalendarEvent event) {
        // Slot times are local UK wall-clock times; convert to UTC for the file.
        ZonedDateTime start = ZonedDateTime.of(event.date(), event.startTime(), UK)
                .withZoneSameInstant(ZoneId.of("UTC"));
        ZonedDateTime end = ZonedDateTime.of(event.date(), event.endTime(), UK)
                .withZoneSameInstant(ZoneId.of("UTC"));
        ZonedDateTime stamp = ZonedDateTime.now(ZoneId.of("UTC"));

        StringBuilder ics = new StringBuilder();
        ics.append("BEGIN:VCALENDAR").append(CRLF);
        ics.append("VERSION:2.0").append(CRLF);
        ics.append("PRODID:-//GiveDay//Volunteering//EN").append(CRLF);
        ics.append("CALSCALE:GREGORIAN").append(CRLF);
        ics.append("METHOD:PUBLISH").append(CRLF);
        ics.append("BEGIN:VEVENT").append(CRLF);
        appendFolded(ics, "UID", event.bookingReference() + "@giveday");
        appendFolded(ics, "DTSTAMP", UTC_STAMP.format(stamp));
        appendFolded(ics, "DTSTART", UTC_STAMP.format(start));
        appendFolded(ics, "DTEND", UTC_STAMP.format(end));
        appendFolded(ics, "SUMMARY", escape(event.opportunityTitle() + " - " + event.organisationName()));
        if (event.location() != null && !event.location().isBlank()) {
            appendFolded(ics, "LOCATION", escape(event.location()));
        }
        appendFolded(ics, "DESCRIPTION", escape(buildDescription(event)));
        if (event.url() != null && !event.url().isBlank()) {
            appendFolded(ics, "URL", escape(event.url()));
        }
        appendFolded(ics, "ORGANIZER;CN=" + escape(event.organisationName()), "MAILTO:no-reply@giveday.local");
        ics.append("STATUS:CONFIRMED").append(CRLF);
        ics.append("END:VEVENT").append(CRLF);
        ics.append("END:VCALENDAR").append(CRLF);

        return ics.toString().getBytes(StandardCharsets.UTF_8);
    }

    private String buildDescription(CalendarEvent event) {
        StringBuilder description = new StringBuilder();
        description.append("Volunteering with ").append(event.organisationName()).append(".\n");
        if (event.description() != null && !event.description().isBlank()) {
            description.append(event.description()).append("\n");
        }
        description.append("Booking reference: ").append(event.bookingReference());
        return description.toString();
    }

    /**
     * Escapes the characters RFC 5545 reserves inside a text value. Backslash must be
     * replaced first, otherwise the escapes introduced below would be escaped again.
     */
    static String escape(String value) {
        if (value == null) {
            return "";
        }
        return value
                .replace("\\", "\\\\")
                .replace(";", "\\;")
                .replace(",", "\\,")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace("\r", "\\n");
    }

    /**
     * Writes {@code NAME:value}, folding at 75 octets as the specification requires.
     * Continuation lines begin with a single space.
     */
    static void appendFolded(StringBuilder target, String name, String value) {
        String line = name + ":" + value;
        byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= 75) {
            target.append(line).append(CRLF);
            return;
        }
        int index = 0;
        boolean first = true;
        while (index < bytes.length) {
            // Leave room for the leading space on continuation lines.
            int limit = first ? 75 : 74;
            int length = Math.min(limit, bytes.length - index);
            // Never split a multi-byte UTF-8 character across a fold: back off while the
            // next byte would be a continuation byte. The bounds check must come first.
            while (length > 1 && index + length < bytes.length
                    && (bytes[index + length] & 0xC0) == 0x80) {
                length--;
            }
            target.append(first ? "" : " ")
                    .append(new String(bytes, index, length, StandardCharsets.UTF_8))
                    .append(CRLF);
            index += length;
            first = false;
        }
    }
}
