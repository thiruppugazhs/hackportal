import {adminClient} from '@/lib/supabase';
import {sendTransactionalEmail} from '@/lib/transactional-email';
import {renderEmail} from '@/lib/email-template';
import {generateEventTicketPdf} from '@/lib/ticket-pdf';
import {generateRegistrationInvoice} from '@/lib/registration-invoice';

export async function deliverRegistrationConfirmation(teamId: string): Promise<boolean> {
  const client = adminClient();
  const deliveries = client.from('registration_confirmation_emails');
  const now = new Date();
  const claimUntil = new Date(now.getTime() + 60_000).toISOString();
  const {data: delivery, error} = await deliveries
    .update({claim_until: claimUntil})
    .eq('team_id', teamId)
    .is('accepted_at', null)
    .or(`claim_until.is.null,claim_until.lt.${now.toISOString()}`)
    .select('approval_id')
    .maybeSingle();
  if (error) throw error;
  if (!delivery) {
    const previous = await deliveries.select('accepted_at').eq('team_id', teamId).maybeSingle();
    if (previous.error) throw previous.error;
    return Boolean(previous.data?.accepted_at);
  }

  let accepted = false;
  try {
    const [teamResult, membersResult, settingsResult] = await Promise.all([
      client.from('teams').select('id,owner,name,number,kind,status,created_at').eq('id', teamId).single(),
      client.from('team_members').select('name,email,phone,college,department,roll').eq('team_id', teamId),
      client.from('event_settings').select('name,tagline,venue,event_date,timezone').single(),
    ]);
    const team = teamResult.data;
    if (teamResult.error || !team) throw new Error('Registration unavailable.');
    if (team.status !== 'approved') return true;

    const {data: owner, error: ownerError} = await client
      .from('profiles')
      .select('name,email')
      .eq('id', team.owner)
      .single();
    if (ownerError || !owner?.email) throw new Error('Registered email address unavailable.');
    if (owner.email.endsWith('@deleted.invalid')) return true;

    const settings = settingsResult.data;
    const event = (settings?.name || 'Hackportal').replace(/[\r\n]+/g, ' ').trim() || 'Hackportal';
    const registrationId = 'HACK-' + String(team.number).padStart(4, '0');
    const ticketBytes = await generateEventTicketPdf({
      teamId: team.id,
      registrationId,
      teamName: team.name,
      kind: team.kind,
      registeredAt: team.created_at,
      leaderName: owner.name,
      members: membersResult.data || [],
      eventName: event,
      eventTagline: settings?.tagline,
      eventVenue: settings?.venue,
      eventDate: settings?.event_date,
      timezone: settings?.timezone,
    });
    const ticketBase64 = Buffer.from(ticketBytes).toString('base64');
    const payment = await client.from('registration_payments')
      .select('order_id,payment_id,amount_paise,paid_at').eq('team_id', team.id).maybeSingle();
    if (payment.error) throw payment.error;
    const paid = payment.data?.payment_id ? payment.data : null;
    const attachments = [{name: `${registrationId}-ticket.pdf`, content: ticketBase64}];
    if (paid) {
      const invoice = await generateRegistrationInvoice({
        registrationId, event, email: owner.email, orderId: paid.order_id,
        paymentId: paid.payment_id, paidAt: paid.paid_at, amountPaise: paid.amount_paise,
      });
      attachments.push({name: `${registrationId}-invoice.pdf`, content: Buffer.from(invoice).toString('base64')});
    }
    const invoiceNote = paid ? ' Your payment invoice is also attached.' : '';

    accepted = await sendTransactionalEmail({
      email: owner.email,
      subject: `${event} registration confirmed — Your event ticket`,
      textContent: [
        `Hi ${owner.name},`,
        `Your registration for ${event} is confirmed.`,
        `Registration ID: ${registrationId}` + (team.kind === 'team' ? `\nTeam: ${team.name}` : ''),
        settings?.venue ? `Venue: ${settings.venue}` : '',
        'Your event ticket PDF with the check-in QR code is attached.' + invoiceNote + ' Please present the ticket at the reception desk.',
        `See you at ${event}!\nThe event organizing team`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      htmlContent: renderEmail({
        title: 'Registration confirmed — Ticket attached',
        intro:
          `Hi ${owner.name},\n\nCongratulations! Your registration for ${event} is confirmed.` +
          (team.kind === 'team' ? `\nTeam: ${team.name}` : '') +
          '\n\nYour event ticket PDF (with QR code for reception check-in) is attached.' + invoiceNote + ' Attendance check-in at the reception desk is required before participating.',
        label: 'Registration ID',
        value: registrationId,
        footer: 'Bring the attached PDF ticket on event day, or download it anytime from Hackportal.\nThe event organizing team',
      }),
      attachments,
      tag: 'registration-confirmation',
      idempotencyKey: delivery.approval_id,
    });
    if (!accepted) throw new Error('Email provider did not confirm acceptance.');
    return true;
  } finally {
    const {error: saveError} = await client
      .from('registration_confirmation_emails')
      .update({claim_until: null, accepted_at: accepted ? new Date().toISOString() : null})
      .eq('approval_id', delivery.approval_id)
      .eq('claim_until', claimUntil);
    if (saveError) throw saveError;
  }
}
