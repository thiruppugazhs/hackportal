import {PDFDocument, StandardFonts, rgb, type PDFFont} from 'pdf-lib';

type RegistrationInvoiceData = {
  registrationId: string;
  event: string;
  email: string;
  paymentId: string;
  orderId: string;
  paidAt: string;
  amountPaise: number;
};

function fitLines(text: string, font: PDFFont, size: number, width: number, limit: number) {
  const supported = new Set(font.getCharacterSet());
  let remaining = Array.from(text.replace(/\s+/g, ' ').trim())
    .map(char => supported.has(char.codePointAt(0)!) ? char : '?').join('');
  const lines: string[] = [];
  const fits = (value: string) => font.widthOfTextAtSize(value, size) <= width;

  while (remaining && lines.length < limit) {
    if (fits(remaining)) { lines.push(remaining); break; }

    const lastLine = lines.length === limit - 1;
    const suffix = lastLine ? '...' : '';
    let end = 1;
    while (end < remaining.length && fits(remaining.slice(0, end + 1) + suffix)) end++;
    const wordEnd = remaining.lastIndexOf(' ', end);
    if (!lastLine && wordEnd > 0) end = wordEnd;
    lines.push(remaining.slice(0, end).trimEnd() + suffix);
    remaining = remaining.slice(end).trimStart();
  }
  return lines;
}

export async function generateRegistrationInvoice(data: RegistrationInvoiceData) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Registration payment invoice - ' + data.registrationId);
  pdf.setAuthor('Hackportal');
  const [regular, bold, mono] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedFont(StandardFonts.Courier),
  ]);
  const page = pdf.addPage([595.28, 841.89]);
  const ink = rgb(0.10, 0.12, 0.15);
  const muted = rgb(0.32, 0.35, 0.40);
  const border = rgb(0.86, 0.87, 0.90);
  const panel = rgb(0.955, 0.96, 0.97);
  const yellow = rgb(1, 0.76, 0.03);
  const paleYellow = rgb(1, 0.97, 0.87);
  const white = rgb(1, 1, 1);
  const headerMuted = rgb(0.83, 0.86, 0.89);
  const left = 44;
  const right = page.getWidth() - left;
  const innerLeft = left + 20;
  const innerRight = right - 20;
  const width = right - left;

  const amount = 'INR ' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(data.amountPaise / 100);
  const paidDate = new Date(data.paidAt);
  const paidAt = Number.isNaN(paidDate.getTime()) ? 'Timestamp unavailable' : new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }).format(paidDate) + ' IST';

  function text(value: string, x: number, y: number, size: number, font = regular, color = ink) {
    page.drawText(value, {x, y, size, font, color});
  }
  function rightText(value: string, x: number, y: number, size: number, font = regular, color = ink) {
    text(value, x - font.widthOfTextAtSize(value, size), y, size, font, color);
  }
  function label(value: string, x: number, y: number) {
    text(value, x, y, 9, bold, muted);
  }
  function field(value: string, x: number, y: number, span: number, lines = 2, font = regular) {
    fitLines(value, font, 11, span, lines).forEach((line, index) => text(line, x, y - 15 * index, 11, font));
  }
  function rule(y: number, start = left, end = right) {
    page.drawLine({start: {x: start, y}, end: {x: end, y}, thickness: 0.7, color: border});
  }

  page.drawRectangle({x: left, y: 647, width, height: 147, color: ink});
  page.drawRectangle({x: left, y: 789, width, height: 5, color: yellow});
  text('HACKPORTAL', innerLeft, 757, 11, bold, yellow);
  text('Registration payment invoice', innerLeft, 717, 29, bold, white);
  fitLines(data.event, regular, 13, width - 40, 2).forEach((line, index) => {
    text(line, innerLeft, 689 - 17 * index, 13, regular, headerMuted);
  });

  page.drawRectangle({x: left, y: 517, width, height: 108, borderColor: border, borderWidth: 0.7});
  const detailsX = 334;
  page.drawLine({start: {x: detailsX - 19, y: 532}, end: {x: detailsX - 19, y: 610}, thickness: 0.7, color: border});
  label('BILLED TO', innerLeft, 600);
  field(data.email, innerLeft, 580, detailsX - innerLeft - 34, 4);
  label('INVOICE REFERENCE', detailsX, 600);
  field(data.registrationId, detailsX, 580, innerRight - detailsX, 2, bold);
  label('PAID ON', detailsX, 550);
  field(paidAt, detailsX, 531, innerRight - detailsX, 1);

  page.drawRectangle({x: left, y: 465, width, height: 27, color: panel});
  label('DESCRIPTION', innerLeft, 475);
  rightText('AMOUNT', innerRight, 475, 9, bold, muted);
  text('Hackathon registration', innerLeft, 438, 12, bold);
  rightText(amount, innerRight, 438, 12);
  rule(419);

  page.drawRectangle({x: left, y: 333, width, height: 66, color: paleYellow});
  page.drawRectangle({x: left, y: 333, width: 4, height: 66, color: yellow});
  text('Total paid', innerLeft, 359, 14, bold);
  rightText(amount, innerRight, 356, 24, bold);

  text('Payment details', left, 300, 14, bold);
  rule(286);
  label('RAZORPAY PAYMENT ID', left, 264);
  field(data.paymentId, left, 245, width, 2, mono);
  label('RAZORPAY ORDER ID', left, 207);
  field(data.orderId, left, 188, width, 2, mono);

  rule(94);
  text('Issued by Hackportal for your registration records.', left, 74, 9, regular, muted);
  return pdf.save();
}
