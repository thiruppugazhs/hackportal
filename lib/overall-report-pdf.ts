import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';
import type {OverallReport} from '@/lib/overall-report';

export async function generateOverallReportPdf(report: OverallReport) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Hackportal overall activity report');
  pdf.setAuthor('Hackportal');
  const [regular, bold] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold),
  ]);
  const page = pdf.addPage([595.28, 841.89]);
  const ink = rgb(0.10, 0.12, 0.15);
  const muted = rgb(0.32, 0.35, 0.40);
  const yellow = rgb(1, 0.76, 0.03);
  const gray = rgb(0.95, 0.96, 0.97);
  const white = rgb(1, 1, 1);
  const border = rgb(0.86, 0.87, 0.90);
  const left = 44;
  const width = page.getWidth() - 2 * left;
  const right = left + width;
  const date = new Intl.DateTimeFormat('en-IN', {dateStyle: 'medium', timeZone: 'Asia/Kolkata'});
  const start = date.format(new Date(report.range.since));
  const end = date.format(new Date(Date.parse(report.range.until) - 1));
  const generated = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(new Date(report.generatedAt));

  page.drawRectangle({x: left, y: 692, width, height: 106, color: ink});
  page.drawRectangle({x: left, y: 794, width, height: 4, color: yellow});
  page.drawText('HACKPORTAL', {x: left + 18, y: 768, size: 10, font: bold, color: yellow});
  page.drawText('Overall activity report', {x: left + 18, y: 736, size: 27, font: bold, color: white});
  page.drawText(start + ' to ' + end + ' (IST)', {x: left + 18, y: 710, size: 12, font: regular, color: white});

  let y = 670;
  for (const group of report.groups) {
    page.drawRectangle({x: left, y: y - 19, width, height: 23, color: gray});
    page.drawText(group.label, {x: left + 12, y: y - 11, size: 11, font: bold, color: ink});
    y -= 32;
    for (const metric of group.metrics) {
      const value = typeof metric.value === 'number' ? metric.value.toLocaleString('en-IN') : metric.value;
      page.drawText(metric.label, {x: left + 12, y, size: 10.5, font: regular, color: ink});
      page.drawText(value, {x: right - 12 - bold.widthOfTextAtSize(value, 10.5), y, size: 10.5, font: bold, color: ink});
      page.drawLine({start: {x: left, y: y - 8}, end: {x: right, y: y - 8}, thickness: 0.5, color: border});
      y -= 23;
    }
    y -= 8;
  }

  page.drawText('Generated ' + generated + ' IST', {x: left, y: 76, size: 9, font: bold, color: muted});
  page.drawText('Counts reflect the records available at export time.', {x: left, y: 60, size: 9, font: regular, color: muted});
  page.drawText('Gross payments are shown before refunds and fees.', {x: left, y: 46, size: 9, font: regular, color: muted});
  return pdf.save();
}
