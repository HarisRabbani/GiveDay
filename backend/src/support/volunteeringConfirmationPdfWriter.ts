import PDFDocument from 'pdfkit';
import { dateIn, type LocalDate, type LocalTime } from './time.js';

/**
 * Produces the volunteering confirmation a volunteer can give an employer as evidence for
 * a workplace volunteering (VTO) day. Deliberately plain: it states the facts an employer
 * needs and nothing more.
 */

const INK = '#111827';
const MUTED = '#6b7280';
const RULE = '#e5e7eb';
const MARGIN = 56;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The facts printed on the confirmation. */
export interface Confirmation {
  bookingReference: string;
  volunteerName: string;
  companyName: string | null;
  teamName: string | null;
  organisationName: string;
  opportunityTitle: string;
  venue: string | null;
  date: LocalDate;
  startTime: LocalTime;
  endTime: LocalTime;
  partySize: number;
  hours: number;
  status: string;
  generatedAt: Date;
}

/** `d MMMM yyyy`, for example "1 May 2026". */
export function longDate(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatHours(hours: number): string {
  if (Math.abs(hours - Math.round(hours)) < 0.01) {
    const whole = Math.round(hours);
    return `${whole}${whole === 1 ? ' hour' : ' hours'}`;
  }
  return `${hours.toFixed(1)} hours`;
}

function readableStatus(status: string | null): string {
  if (status === null || status === '') {
    return '-';
  }
  const lower = status.replace(/_/g, ' ').toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function isPresent(value: string | null): value is string {
  return value !== null && value.trim() !== '';
}

export function writeConfirmation(confirmation: Confirmation): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
      info: { Title: 'Volunteering confirmation', Producer: 'GiveDay', Creator: 'GiveDay' },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);

    const width = document.page.width - MARGIN * 2;
    document.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Volunteering confirmation', MARGIN, MARGIN, {
      width,
    });
    document.moveDown(0.2);
    document
      .font('Helvetica')
      .fontSize(11)
      .fillColor(MUTED)
      .text(`Issued by GiveDay - reference ${confirmation.bookingReference}`, { width });
    document.moveDown(1.6);
    document
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor(INK)
      .text('This confirms the volunteering session recorded below.', { width });
    document.moveDown(0.8);

    const rows: [string, string][] = [['Volunteer', confirmation.volunteerName]];
    if (isPresent(confirmation.companyName)) rows.push(['Company', confirmation.companyName]);
    if (isPresent(confirmation.teamName)) rows.push(['Team', confirmation.teamName]);
    rows.push(['Organisation', confirmation.organisationName]);
    rows.push(['Opportunity', confirmation.opportunityTitle]);
    if (isPresent(confirmation.venue)) rows.push(['Location', confirmation.venue]);
    rows.push(['Date', longDate(confirmation.date)]);
    rows.push(['Time', `${confirmation.startTime.slice(0, 5)} to ${confirmation.endTime.slice(0, 5)}`]);
    rows.push(['Hours', formatHours(confirmation.hours)]);
    rows.push(['People attending', String(confirmation.partySize)]);
    rows.push(['Total volunteer hours', formatHours(confirmation.hours * confirmation.partySize)]);
    rows.push(['Status', readableStatus(confirmation.status)]);
    rows.push(['Booking reference', confirmation.bookingReference]);

    const labelWidth = width * 0.36;
    const valueWidth = width * 0.64;
    const padding = 8;
    let y = document.y;
    for (const [label, value] of rows) {
      document.font('Helvetica').fontSize(11);
      const valueHeight = document.heightOfString(value || '-', { width: valueWidth - padding * 2 });
      document.fontSize(10);
      const labelHeight = document.heightOfString(label, { width: labelWidth - padding * 2 });
      const height = Math.max(valueHeight, labelHeight) + padding * 2;
      document
        .font('Helvetica')
        .fontSize(10)
        .fillColor(MUTED)
        .text(label, MARGIN + padding, y + (height - labelHeight) / 2, { width: labelWidth - padding * 2 });
      document
        .font('Helvetica')
        .fontSize(11)
        .fillColor(INK)
        .text(value || '-', MARGIN + labelWidth + padding, y + (height - valueHeight) / 2, {
          width: valueWidth - padding * 2,
        });
      document
        .strokeColor(RULE)
        .lineWidth(0.75)
        .moveTo(MARGIN, y + height)
        .lineTo(MARGIN + width, y + height)
        .stroke();
      y += height;
    }

    document
      .font('Helvetica')
      .fontSize(9)
      .fillColor(MUTED)
      .text(
        `Generated on ${longDate(dateIn(confirmation.generatedAt))}. Verify this reference with the organisation named above.`,
        MARGIN,
        y + 24,
        { width },
      );
    document.end();
  });
}
