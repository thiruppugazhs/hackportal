import {adminClient} from '@/lib/supabase';
import {sendTransactionalEmail} from '@/lib/transactional-email';
import {renderEmail} from '@/lib/email-template';
import {generateEventTicketPdf} from '@/lib/ticket-pdf';

// Called by the admin-only save action after the registration update commits.
export async function deliverRegistrationConfirmation(teamId: string): Promise<void> {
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
  if (!delivery) return;

  let accepted = false;
  try {
    const [teamResult, membersResult, settingsResult] = await Promise.all([
      client.from('teams').select('id,owner,name,number,kind,status,created_at').eq('id', teamId).single(),
      client.from('team_members').select('name,email,phone,college,department,roll').eq('team_id', teamId),
      client.from('event_settings').select('name,tagline,venue,event_date,timezone').single(),
    ]);
    const team = teamResult.data;
    if (teamResult.error || !team) throw new Error('Registration unavailable.');
    if (team.status !== 'approved') return;

    const {data: owner, error: ownerError} = await client
      .from('profiles')
      .select('name,email')
      .eq('id', team.owner)
      .single();
    if (ownerError || !owner?.email) throw new Error('Registered email address unavailable.');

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

    accepted = await sendTransactionalEmail({
      email: owner.email,
      subject: `${event} registration confirmed — Your event ticket`,
      textContent: [
        `Hi ${owner.name},`,
        `Congratulations! Your registration for ${event} was approved and is now confirmed.`,
        `Registration ID: ${registrationId}` + (team.kind === 'team' ? `\nTeam: ${team.name}` : ''),
        settings?.venue ? `Venue: ${settings.venue}` : '',
        'Your official event ticket PDF with your check-in QR code is attached to this email. Please present it at the reception desk on event day to mark your attendance and unlock participation.',
        `See you at ${event}!\nThe event organizing team`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      htmlContent: renderEmail({
        title: 'Registration confirmed — Ticket attached',
        intro:
          `Hi ${owner.name},\n\nCongratulations! Your registration for ${event} is confirmed.` +
          (team.kind === 'team' ? `\nTeam: ${team.name}` : '') +
          '\n\nYour event ticket PDF (with QR code for reception check-in) is attached. Attendance check-in at the reception desk is required before participating.',
        label: 'Registration ID',
        value: registrationId,
        footer: 'Bring the attached PDF ticket on event day, or download it anytime from Hackportal.\nThe event organizing team',
      }),
      attachments: [
        {
          name: `${registrationId}-ticket.pdf`,
          content: ticketBase64,
        },
      ],
      tag: 'registration-confirmation',
      idempotencyKey: delivery.approval_id,
    });
    if (!accepted) throw new Error('Email provider did not confirm acceptance.');
  } finally {
    const {error: saveError} = await client
      .from('registration_confirmation_emails')
      .update({claim_until: null, accepted_at: accepted ? new Date().toISOString() : null})
      .eq('approval_id', delivery.approval_id)
      .eq('claim_until', claimUntil);
    if (saveError) throw saveError;
  }
}
