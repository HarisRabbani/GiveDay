package com.giveday.support;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

/**
 * Produces the volunteering confirmation a volunteer can give an employer as evidence
 * for a workplace volunteering (VTO) day.
 *
 * <p>Deliberately plain: it states the facts an employer needs and nothing more.
 */
@Component
public class VolunteeringConfirmationPdfWriter {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("d MMMM yyyy");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
    private static final Color INK = new Color(17, 24, 39);
    private static final Color MUTED = new Color(107, 114, 128);
    private static final Color RULE = new Color(229, 231, 235);

    /** The facts printed on the confirmation. */
    public record Confirmation(
            String bookingReference,
            String volunteerName,
            String companyName,
            String teamName,
            String organisationName,
            String opportunityTitle,
            String venue,
            LocalDate date,
            LocalTime startTime,
            LocalTime endTime,
            int partySize,
            double hours,
            String status,
            java.time.Instant generatedAt) {
    }

    public byte[] write(Confirmation confirmation) {
        Document document = new Document(PageSize.A4, 56, 56, 56, 56);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        PdfWriter.getInstance(document, out);
        document.open();
        try {
            Font titleFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 20, INK);
            Font subtitleFont = FontFactory.getFont(FontFactory.HELVETICA, 11, MUTED);
            Font sectionFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, INK);
            Font footnoteFont = FontFactory.getFont(FontFactory.HELVETICA, 9, MUTED);

            Paragraph title = new Paragraph("Volunteering confirmation", titleFont);
            title.setSpacingAfter(4f);
            document.add(title);

            Paragraph subtitle = new Paragraph(
                    "Issued by GiveDay - reference " + confirmation.bookingReference(), subtitleFont);
            subtitle.setSpacingAfter(20f);
            document.add(subtitle);

            Paragraph statement = new Paragraph(
                    "This confirms the volunteering session recorded below.", sectionFont);
            statement.setSpacingAfter(12f);
            document.add(statement);

            PdfPTable table = new PdfPTable(2);
            table.setWidthPercentage(100);
            table.setWidths(new float[] { 36f, 64f });

            addRow(table, "Volunteer", confirmation.volunteerName());
            if (isPresent(confirmation.companyName())) {
                addRow(table, "Company", confirmation.companyName());
            }
            if (isPresent(confirmation.teamName())) {
                addRow(table, "Team", confirmation.teamName());
            }
            addRow(table, "Organisation", confirmation.organisationName());
            addRow(table, "Opportunity", confirmation.opportunityTitle());
            if (isPresent(confirmation.venue())) {
                addRow(table, "Location", confirmation.venue());
            }
            addRow(table, "Date", confirmation.date().format(DATE));
            addRow(table, "Time", confirmation.startTime().format(TIME) + " to "
                    + confirmation.endTime().format(TIME));
            addRow(table, "Hours", formatHours(confirmation.hours()));
            addRow(table, "People attending", String.valueOf(confirmation.partySize()));
            addRow(table, "Total volunteer hours",
                    formatHours(confirmation.hours() * confirmation.partySize()));
            addRow(table, "Status", readableStatus(confirmation.status()));
            addRow(table, "Booking reference", confirmation.bookingReference());

            document.add(table);

            Paragraph footnote = new Paragraph(
                    "Generated on " + DATE.format(confirmation.generatedAt()
                            .atZone(java.time.ZoneId.of("Europe/London")).toLocalDate())
                            + ". Verify this reference with the organisation named above.",
                    footnoteFont);
            footnote.setSpacingBefore(24f);
            document.add(footnote);
        } finally {
            document.close();
        }
        return out.toByteArray();
    }

    private void addRow(PdfPTable table, String label, String value) {
        Font labelFont = FontFactory.getFont(FontFactory.HELVETICA, 10, MUTED);
        Font valueFont = FontFactory.getFont(FontFactory.HELVETICA, 11, INK);

        PdfPCell labelCell = new PdfPCell(new Phrase(label, labelFont));
        PdfPCell valueCell = new PdfPCell(new Phrase(value == null ? "-" : value, valueFont));
        for (PdfPCell cell : new PdfPCell[] { labelCell, valueCell }) {
            cell.setBorder(Element.ALIGN_BOTTOM);
            cell.setBorderColor(RULE);
            cell.setPaddingTop(8f);
            cell.setPaddingBottom(8f);
            cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        }
        table.addCell(labelCell);
        table.addCell(valueCell);
    }

    private String formatHours(double hours) {
        if (Math.abs(hours - Math.round(hours)) < 0.01) {
            long whole = Math.round(hours);
            return whole + (whole == 1 ? " hour" : " hours");
        }
        return String.format(java.util.Locale.UK, "%.1f hours", hours);
    }

    private String readableStatus(String status) {
        if (status == null) {
            return "-";
        }
        String lower = status.replace('_', ' ').toLowerCase(java.util.Locale.UK);
        return Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
    }

    private boolean isPresent(String value) {
        return value != null && !value.isBlank();
    }
}
