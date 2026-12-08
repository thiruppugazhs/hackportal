import {PDFDocument,StandardFonts,rgb,type PDFFont} from 'pdf-lib';
import QRCode from 'qrcode';
import {signTicketPayload} from './ticket-token.mjs';

export type TicketMember = {
  name: string;
  email: string;
  phone?: string | null;
  college?: string | null;
  department?: string | null;
  roll?: string | null;
};

export type EventTicketData = {
  teamId: string;
  registrationId: string;
  teamName: string;
  kind: string;
  registeredAt?: string | null;
  leaderName: string;
  members: TicketMember[];
  eventName: string;
  eventTagline?: string | null;
  eventVenue?: string | null;
  eventDate?: string | null;
  timezone?: string | null;
  qrPayload?: string;
};

// Standard PDF Helvetica fonts use WinAnsi encoding; replace unsupported characters safely.
function safeText(input?: string | null): string {
  return String(input || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number, maxLines = 4): string[] {
  const clean = safeText(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        let trimmed = word;
        while (trimmed.length > 1 && font.widthOfTextAtSize(trimmed + '...', size) > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        current = trimmed + '...';
      }
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function formatEventDate(iso?: string | null, tz = 'Asia/Kolkata'): string {
  if (!iso) return 'DATE TO BE ANNOUNCED';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'DATE TO BE ANNOUNCED';
  try {
    const datePart = d
      .toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: tz})
      .toUpperCase();
    const timePart = d
      .toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz})
      .toUpperCase();
    const tzLabel = tz === 'Asia/Kolkata' ? 'IST' : tz;
    return `${datePart}, ${timePart} (${tzLabel})`;
  } catch {
    return d.toUTCString();
  }
}

function formatShortDate(iso?: string | null, tz = 'Asia/Kolkata'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d
      .toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: tz})
      .toUpperCase();
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export async function generateEventTicketPdf(data: EventTicketData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const pageWidth = 595.28; // A4 width in pt
  const pageHeight = 841.89; // A4 height in pt
  const page = pdf.addPage([pageWidth, pageHeight]);

  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const tz = data.timezone || 'Asia/Kolkata';
  const eventName = safeText(data.eventName) || 'Hackportal';
  const subtitle = safeText(data.eventTagline) || `${eventName} - Official Event Pass`;
  const venue = safeText(data.eventVenue) || 'Venue to be announced';
  const eventDateText = formatEventDate(data.eventDate, tz);
  const registeredDateText = formatShortDate(data.registeredAt, tz);
  const qrPayload = data.qrPayload || signTicketPayload(data.teamId);

  const qrPngBuffer = await QRCode.toBuffer(qrPayload, {
    type: 'png',
    width: 440,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {dark: '#000000', light: '#FFFFFF'},
  });
  const qrImage = await pdf.embedPng(qrPngBuffer);

  const marginX = 42;
  const cardWidth = pageWidth - marginX * 2; // 511.28pt
  const accentHeight = 6;
  const qrPanelSize = 200;
  const membersList = data.members.slice(0, 6);
  const memberSectionHeight = membersList.length > 0 ? 34 + membersList.length * 16 : 0;
  const cardHeight = 252 + memberSectionHeight;

  const headingY = pageHeight - 66;
  const cardTop = headingY - 20;
  const cardBottom = cardTop - cardHeight;

  // Colors matching the reference ticket card design
  const colorTitle = rgb(0.06, 0.08, 0.12);
  const colorMuted = rgb(0.24, 0.28, 0.35);
  const colorCardBg = rgb(0.955, 0.96, 0.968);
  const colorBorder = rgb(0.32, 0.36, 0.42);
  const colorDivider = rgb(0.84, 0.86, 0.9);
  const colorAccent = rgb(0.145, 0.388, 0.922); // #2563EB top accent bar
  const colorWhite = rgb(1, 1, 1);

  // Page Title: "This is your ticket"
  page.drawText('This is your ticket', {
    x: marginX + 2,
    y: headingY,
    size: 20,
    font: fontBold,
    color: colorTitle,
  });

  // Main Ticket Card background + border
  page.drawRectangle({
    x: marginX,
    y: cardBottom,
    width: cardWidth,
    height: cardHeight,
    color: colorCardBg,
    borderColor: colorBorder,
    borderWidth: 1,
  });

  // Top accent bar across card width
  page.drawRectangle({
    x: marginX + 0.5,
    y: cardTop - accentHeight,
    width: cardWidth - 1,
    height: accentHeight,
    color: colorAccent,
  });

  // Right white square panel with QR code
  const qrPanelX = marginX + cardWidth - qrPanelSize - 16;
  const qrPanelY = cardTop - accentHeight - 16 - qrPanelSize;
  page.drawRectangle({
    x: qrPanelX,
    y: qrPanelY,
    width: qrPanelSize,
    height: qrPanelSize,
    color: colorWhite,
  });

  const qrPadding = 10;
  page.drawImage(qrImage, {
    x: qrPanelX + qrPadding,
    y: qrPanelY + qrPadding,
    width: qrPanelSize - qrPadding * 2,
    height: qrPanelSize - qrPadding * 2,
  });

  // Left column text layout
  const leftX = marginX + 16;
  const leftMaxWidth = qrPanelX - leftX - 18;
  let cursorY = cardTop - accentHeight - 22;

  // Subtitle / Organization line
  const subtitleLines = wrapText(subtitle, fontRegular, 9.5, leftMaxWidth, 1);
  for (const line of subtitleLines) {
    page.drawText(line, {x: leftX, y: cursorY, size: 9.5, font: fontRegular, color: colorMuted});
    cursorY -= 16;
  }

  // Large bold Event Name
  const eventLines = wrapText(eventName, fontBold, 16.5, leftMaxWidth, 2);
  for (const line of eventLines) {
    page.drawText(line, {x: leftX, y: cursorY, size: 16.5, font: fontBold, color: colorTitle});
    cursorY -= 21;
  }

  cursorY -= 12;

  // Venue
  const venueLines = wrapText(venue, fontRegular, 9.5, leftMaxWidth, 2);
  for (const line of venueLines) {
    page.drawText(line, {x: leftX, y: cursorY, size: 9.5, font: fontRegular, color: colorMuted});
    cursorY -= 14;
  }

  // Event Date & Time (Bold)
  const dateLines = wrapText(eventDateText, fontBold, 9.5, leftMaxWidth, 2);
  for (const line of dateLines) {
    page.drawText(line, {x: leftX, y: cursorY, size: 9.5, font: fontBold, color: colorTitle});
    cursorY -= 14;
  }

  // Three-column metadata block: ISSUED TO | REGISTRATION ID | TICKET
  const metaTopY = Math.min(cursorY - 14, qrPanelY + 62);
  const col1X = leftX;
  const col2X = leftX + 94;
  const col3X = leftX + 188;

  page.drawText('ISSUED TO', {x: col1X, y: metaTopY, size: 9, font: fontBold, color: colorTitle});
  page.drawText('REGISTRATION ID', {x: col2X, y: metaTopY, size: 9, font: fontBold, color: colorTitle});
  page.drawText('TICKET', {x: col3X, y: metaTopY, size: 9, font: fontBold, color: colorTitle});

  // Col 1 values: Team name & leader
  const col1Lines = wrapText(data.teamName || data.leaderName, fontBold, 8.5, 88, 2);
  let col1Y = metaTopY - 14;
  for (const line of col1Lines) {
    page.drawText(line, {x: col1X, y: col1Y, size: 8.5, font: fontBold, color: colorMuted});
    col1Y -= 12;
  }
  if (data.kind === 'team' && data.leaderName && safeText(data.leaderName) !== safeText(data.teamName)) {
    for (const line of wrapText(data.leaderName, fontRegular, 8, 88, 1)) {
      page.drawText(line, {x: col1X, y: col1Y, size: 8, font: fontRegular, color: colorMuted});
      col1Y -= 11;
    }
  }

  // Col 2 values: Registration ID + Registered + Date
  page.drawText(safeText(data.registrationId), {x: col2X, y: metaTopY - 14, size: 8.5, font: fontBold, color: colorMuted});
  page.drawText('Registered', {x: col2X, y: metaTopY - 26, size: 8.5, font: fontRegular, color: colorMuted});
  if (registeredDateText) {
    page.drawText(registeredDateText, {x: col2X, y: metaTopY - 38, size: 8, font: fontRegular, color: colorMuted});
  }

  // Col 3 values: Participation type + member count + Approved
  const participationLabel = data.kind === 'individual' ? 'Individual Pass' : 'Team Admission';
  const countLabel = `${Math.max(1, data.members.length)} ${data.members.length === 1 ? 'Member' : 'Members'}`;
  page.drawText(participationLabel, {x: col3X, y: metaTopY - 14, size: 8.5, font: fontRegular, color: colorMuted});
  page.drawText(countLabel, {x: col3X, y: metaTopY - 26, size: 8.5, font: fontRegular, color: colorMuted});
  page.drawText('APPROVED', {x: col3X, y: metaTopY - 38, size: 8, font: fontBold, color: colorAccent});

  // Team Members details strip at bottom of card
  if (membersList.length > 0) {
    const dividerY = qrPanelY - 14;
    page.drawLine({
      start: {x: leftX, y: dividerY},
      end: {x: marginX + cardWidth - 16, y: dividerY},
      thickness: 0.75,
      color: colorDivider,
    });

    let memberY = dividerY - 16;
    page.drawText('TEAM DETAILS & PARTICIPANTS (PRESENT THIS QR AT RECEPTION FOR CHECK-IN)', {
      x: leftX,
      y: memberY,
      size: 8,
      font: fontBold,
      color: colorTitle,
    });
    memberY -= 14;

    const fullRowWidth = cardWidth - 32;
    for (let i = 0; i < membersList.length; i++) {
      const m = membersList[i];
      const metaParts = [m.college, m.department, m.roll ? `Roll: ${m.roll}` : null].filter(Boolean);
      const lineText = `${i + 1}. ${safeText(m.name)} (${safeText(m.email)})${metaParts.length ? ' - ' + safeText(metaParts.join(', ')) : ''}`;
      const [line] = wrapText(lineText, fontRegular, 8.5, fullRowWidth, 1);
      if (line) {
        page.drawText(line, {x: leftX, y: memberY, size: 8.5, font: fontRegular, color: colorMuted});
      }
      memberY -= 15;
    }
  }

  // Centered footer beneath card matching reference layout
  const year = new Date().getFullYear();
  const footerText = `© ${year} ${eventName} - All Rights Reserved.`;
  const footerWidth = fontRegular.widthOfTextAtSize(footerText, 8.5);
  page.drawText(footerText, {
    x: (pageWidth - footerWidth) / 2,
    y: cardBottom - 18,
    size: 8.5,
    font: fontRegular,
    color: colorMuted,
  });

  return pdf.save();
}
