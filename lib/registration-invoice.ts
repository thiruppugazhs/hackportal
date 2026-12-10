import {PDFDocument, StandardFonts} from 'pdf-lib';

export async function generateRegistrationInvoice(data: {
  registrationId: string;
  event: string;
  email: string;
  paymentId: string;
  orderId: string;
  paidAt: string;
  amountPaise: number;
}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595, 420]);
  page.drawText('Registration payment invoice', {x: 36, y: 366, size: 23, font: bold});
  const amount = new Intl.NumberFormat('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})
    .format(data.amountPaise / 100);
  const paidAt = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(data.paidAt));
  const lines = [
    'Invoice reference: ' + data.registrationId,
    'Event: ' + data.event,
    'Billed to: ' + data.email,
    'Item: Hackathon registration',
    'Amount paid: INR ' + amount,
    'Paid on: ' + paidAt + ' IST',
    'Razorpay payment: ' + data.paymentId,
    'Razorpay order: ' + data.orderId,
  ];
  for (const [index, line] of lines.entries()) {
    page.drawText(line.replace(/[^\x20-\x7E]/g, ' ').slice(0, 125), {
      x: 36, y: 323 - index * 29, size: 12, font, maxWidth: 520,
    });
  }
  return pdf.save();
}
