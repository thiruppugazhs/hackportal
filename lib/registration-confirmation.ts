import {adminClient} from '@/lib/supabase';
import {sendTransactionalEmail} from '@/lib/transactional-email';
import {renderEmail} from '@/lib/email-template';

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
    const [teamResult, settingsResult] = await Promise.all([
      client.from('teams').select('owner,name,number,kind,status').eq('id',teamId).single(),
      client.from('event_settings').select('name').single(),
    ]);
    const team = teamResult.data;
    if (teamResult.error || !team) throw new Error('Registration unavailable.');
    if (team.status !== 'approved') return;

    const {data: owner, error: ownerError} = await client
      .from('profiles').select('name,email').eq('id',team.owner).single();
    if (ownerError || !owner?.email) throw new Error('Registered email address unavailable.');

    const event = (settingsResult.data?.name || 'Hackportal').replace(/[\r\n]+/g, ' ').trim() || 'Hackportal';
    const registrationId = 'HACK-' + String(team.number).padStart(4, '0');
    accepted = await sendTransactionalEmail({
      email: owner.email,
      subject: event + ' registration confirmed',
      textContent: [
        `Hi ${owner.name},`,
        `Congratulations! Your registration for ${event} was approved and is now confirmed.`,
        `Registration ID: ${registrationId}` + (team.kind === 'team' ? `\nTeam: ${team.name}` : ''),
        'Sign in to Hackportal to check your dashboard for event details and next steps.',
        `See you at ${event}!\nThe event organizing team`,
      ].join('\n\n'),
      htmlContent:renderEmail({
        title:'Registration confirmed',
        intro:`Hi ${owner.name},\n\nCongratulations! Your registration for ${event} is confirmed.`+
          (team.kind==='team'?`\nTeam: ${team.name}`:''),
        label:'Registration ID',
        value:registrationId,
        footer:'Sign in to Hackportal for event details and next steps.\nThe event organizing team',
      }),
      tag: 'registration-confirmation',
      idempotencyKey: delivery.approval_id,
    });
    if (!accepted) throw new Error('Email provider did not confirm acceptance.');
  } finally {
    const {error: saveError} = await client.from('registration_confirmation_emails')
      .update({claim_until: null, accepted_at: accepted ? new Date().toISOString() : null})
      .eq('approval_id', delivery.approval_id)
      .eq('claim_until', claimUntil);
    if (saveError) throw saveError;
  }
}
