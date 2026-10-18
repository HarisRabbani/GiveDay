package com.giveday.support;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;

class IcsCalendarWriterTest {

    private final IcsCalendarWriter writer = new IcsCalendarWriter();

    private IcsCalendarWriter.CalendarEvent event(String title) {
        return new IcsCalendarWriter.CalendarEvent(
                "GD-ABC123", title, "Canal Trust",
                "Castlefield Basin, Manchester", "Bring waterproofs.",
                LocalDate.of(2026, 10, 2), LocalTime.of(9, 0), LocalTime.of(16, 0),
                "http://localhost:8080/opportunities/1");
    }

    @Test
    void writesAWellFormedSingleEventCalendar() {
        String ics = new String(writer.write(event("Canal clean-up")), StandardCharsets.UTF_8);

        assertThat(ics).startsWith("BEGIN:VCALENDAR\r\n");
        assertThat(ics).endsWith("END:VCALENDAR\r\n");
        assertThat(ics).contains("VERSION:2.0");
        assertThat(ics).contains("BEGIN:VEVENT").contains("END:VEVENT");
        assertThat(ics).contains("UID:GD-ABC123@giveday");
        assertThat(ics).contains("STATUS:CONFIRMED");
        // 09:00 UK time in October is BST, so 08:00 UTC.
        assertThat(ics).contains("DTSTART:20261002T080000Z");
        assertThat(ics).contains("DTEND:20261002T150000Z");
    }

    @Test
    void writesWinterTimesWithoutADaylightSavingOffset() {
        IcsCalendarWriter.CalendarEvent winter = new IcsCalendarWriter.CalendarEvent(
                "GD-WINTER", "Food bank sorting", "City Food Bank", "Leeds", "Warm clothes.",
                LocalDate.of(2027, 1, 12), LocalTime.of(9, 0), LocalTime.of(12, 0), null);

        String ics = new String(writer.write(winter), StandardCharsets.UTF_8);
        assertThat(ics).contains("DTSTART:20270112T090000Z");
    }

    @Test
    void escapesReservedCharacters() {
        assertThat(IcsCalendarWriter.escape("a,b;c\\d\ne")).isEqualTo("a\\,b\\;c\\\\d\\ne");
    }

    @Test
    void foldsLongLinesAtSeventyFiveOctets() {
        StringBuilder target = new StringBuilder();
        IcsCalendarWriter.appendFolded(target, "DESCRIPTION", "x".repeat(300));

        String[] lines = target.toString().split("\r\n");
        assertThat(lines.length).isGreaterThan(1);
        for (String line : lines) {
            assertThat(line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75);
        }
        for (int i = 1; i < lines.length; i++) {
            assertThat(lines[i]).startsWith(" ");
        }
    }

    @Test
    void doesNotSplitMultiByteCharactersAcrossAFold() {
        StringBuilder target = new StringBuilder();
        IcsCalendarWriter.appendFolded(target, "SUMMARY", "é".repeat(120));

        // Unfolding must reproduce the original text exactly.
        String unfolded = target.toString().replace("\r\n ", "").replace("\r\n", "");
        assertThat(unfolded).isEqualTo("SUMMARY:" + "é".repeat(120));
    }
}
