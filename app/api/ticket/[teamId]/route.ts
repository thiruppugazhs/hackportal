import {z} from 'zod';
import {authorize,adminClient} from '@/lib/supabase';
import {generateEventTicketPdf} from '@/lib/ticket-pdf';

export async function GET(_req: Request, {params}: {params: Promise<{teamId: string}>}) {
  const {client, profile, user} = await authorize();
  const {teamId: rawId} = await params;
  const parsed = z.string().uuid().safeParse(rawId);
  if (!parsed.success) return new Response('Invalid team ID', {status: 400});
  const teamId = parsed.data;

  // Enforce access via user's RLS session first; admins, attendance markers, or owning participants can access.
  if (!['admin', 'attendance', 'participant'].includes(profile.role)) {
    return new Response('Forbidden', {status: 403});
  }

  const [teamResult, membersResult, settingsResult] = await Promise.all([
    client.from('teams').select('id,owner,name,number,kind,status,created_at').eq('id', teamId).maybeSingle(),
    client.from('team_members').select('name,email,phone,college,department,roll').eq('team_id', teamId),
    client.from('event_settings').select('name,tagline,venue,event_date,timezone').single(),
  ]);

  const team = teamResult.data;
  if (teamResult.error || !team) return new Response('Ticket not found', {status: 404});
  if (profile.role === 'participant' && team.owner !== user.id) {
    return new Response('Forbidden', {status: 403});
  }
  if (team.status !== 'approved') {
    return new Response('Ticket is available only for approved registrations', {status: 400});
  }

  let leaderName = profile.role === 'participant' ? profile.name : (membersResult.data?.[0]?.name || team.name);
  if (profile.role !== 'participant') {
    const ownerProfile = await adminClient().from('profiles').select('name').eq('id', team.owner).maybeSingle();
    if (ownerProfile.data?.name) leaderName = ownerProfile.data.name;
  }

  const settings = settingsResult.data;
  const registrationId = 'HACK-' + String(team.number).padStart(4, '0');
  const pdfBytes = await generateEventTicketPdf({
    teamId: team.id,
    registrationId,
    teamName: team.name,
    kind: team.kind,
    registeredAt: team.created_at,
    leaderName,
    members: membersResult.data || [],
    eventName: settings?.name || 'Hackportal',
    eventTagline: settings?.tagline,
    eventVenue: settings?.venue,
    eventDate: settings?.event_date,
    timezone: settings?.timezone,
  });

  return new Response(Buffer.from(pdfBytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${registrationId}-ticket.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
