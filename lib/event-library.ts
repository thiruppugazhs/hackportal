import {adminClient} from '@/lib/supabase';

export type EventLibraryStatus = 'live' | 'completed';

export type EventLibraryStats = {
  participants: number;
  judges: number;
  attendance_markers: number;
  teams: number;
  team_members: number;
  problems: number;
  problem_selections: number;
  rounds: number;
  submissions: number;
  evaluations: number;
  check_ins: number;
  feedbacks: number;
  announcements: number;
  support_tickets: number;
  payments_count: number;
  revenue_paise: number;
};

export type EventLibrarySettingsSummary = {
  name: string;
  tagline: string;
  description: string;
  venue: string;
  email: string;
  timezone: string;
  event_date: string | null;
  registration_start: string | null;
  registration_end: string | null;
  min_team: number;
  max_team: number;
  rules: string;
  prizes: string;
  sponsors: string;
  timeline: string;
  faq: string;
};

export type EventLibraryFolder = {
  id: string;
  name: string;
  slug: string;
  status: EventLibraryStatus;
  settings: EventLibrarySettingsSummary;
  stats: EventLibraryStats;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};

export type EventFolderTeamRow = {
  id: string;
  code: string;
  name: string;
  kind: string;
  status: string;
  avatar: string | null;
  memberCount: number;
  members: {name: string; email: string; college: string; department: string}[];
  problemTitle: string | null;
  checkedIn: boolean;
  paid: boolean;
};

export type EventFolderPersonRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  designation: string | null;
  organization: string | null;
  active: boolean;
};

export type EventFolderProblemRow = {
  id: string;
  title: string;
  category: string;
  capacity: number;
  selectedCount: number;
  published: boolean;
};

export type EventFolderRoundRow = {
  id: string;
  name: string;
  position: number;
  maxMarks: number;
  deadline: string | null;
  submissionsCount: number;
  evaluationsCount: number;
  completed: boolean;
};

export type EventFolderAnnouncementRow = {
  id: string;
  title: string;
  priority: string;
  audience: string;
  published: boolean;
  createdAt: string;
};

export type EventLibraryFolderDetail = {
  folder: EventLibraryFolder;
  teams: EventFolderTeamRow[];
  participants: EventFolderPersonRow[];
  judges: EventFolderPersonRow[];
  attendanceMarkers: EventFolderPersonRow[];
  problems: EventFolderProblemRow[];
  rounds: EventFolderRoundRow[];
  announcements: EventFolderAnnouncementRow[];
  supportTicketsCount: number;
  feedbacksCount: number;
  submissionsCount: number;
  evaluationsCount: number;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = Record<string, any>;

export const EMPTY_STATS: EventLibraryStats = {
  participants: 0,
  judges: 0,
  attendance_markers: 0,
  teams: 0,
  team_members: 0,
  problems: 0,
  problem_selections: 0,
  rounds: 0,
  submissions: 0,
  evaluations: 0,
  check_ins: 0,
  feedbacks: 0,
  announcements: 0,
  support_tickets: 0,
  payments_count: 0,
  revenue_paise: 0,
};

function normalizeStats(raw: unknown): EventLibraryStats {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    participants: Number(s.participants || 0),
    judges: Number(s.judges || 0),
    attendance_markers: Number(s.attendance_markers || 0),
    teams: Number(s.teams || 0),
    team_members: Number(s.team_members || 0),
    problems: Number(s.problems || 0),
    problem_selections: Number(s.problem_selections || 0),
    rounds: Number(s.rounds || 0),
    submissions: Number(s.submissions || 0),
    evaluations: Number(s.evaluations || 0),
    check_ins: Number(s.check_ins || 0),
    feedbacks: Number(s.feedbacks || 0),
    announcements: Number(s.announcements || 0),
    support_tickets: Number(s.support_tickets || 0),
    payments_count: Number(s.payments_count || 0),
    revenue_paise: Number(s.revenue_paise || 0),
  };
}

function normalizeSettings(raw: unknown, fallbackName = 'Hackathon Event'): EventLibrarySettingsSummary {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    name: String(s.name || fallbackName),
    tagline: String(s.tagline || ''),
    description: String(s.description || ''),
    venue: String(s.venue || ''),
    email: String(s.email || ''),
    timezone: String(s.timezone || 'Asia/Kolkata'),
    event_date: s.event_date ? String(s.event_date) : null,
    registration_start: s.registration_start ? String(s.registration_start) : null,
    registration_end: s.registration_end ? String(s.registration_end) : null,
    min_team: Number(s.min_team || 2),
    max_team: Number(s.max_team || 4),
    rules: String(s.rules || ''),
    prizes: String(s.prizes || ''),
    sponsors: String(s.sponsors || ''),
    timeline: String(s.timeline || ''),
    faq: String(s.faq || ''),
  };
}

async function safeCount(
  promise: PromiseLike<{count: number | null; error: {code?: string} | null}>,
): Promise<number> {
  const res = await promise;
  if (res.error) return 0;
  return res.count ?? 0;
}

async function computeLiveStats(): Promise<EventLibraryStats> {
  const service = adminClient();
  const [
    participants,
    judges,
    attendance_markers,
    teams,
    team_members,
    problems,
    problem_selections,
    rounds,
    submissions,
    evaluations,
    check_ins,
    feedbacks,
    announcements,
    support_tickets,
    paymentsRes,
  ] = await Promise.all([
    safeCount(service.from('profiles').select('*', {count: 'exact', head: true}).eq('role', 'participant')),
    safeCount(service.from('profiles').select('*', {count: 'exact', head: true}).eq('role', 'judge')),
    safeCount(service.from('profiles').select('*', {count: 'exact', head: true}).eq('role', 'attendance')),
    safeCount(service.from('teams').select('*', {count: 'exact', head: true})),
    safeCount(service.from('team_members').select('*', {count: 'exact', head: true})),
    safeCount(service.from('problem_statements').select('*', {count: 'exact', head: true})),
    safeCount(service.from('problem_selections').select('*', {count: 'exact', head: true})),
    safeCount(service.from('rounds').select('*', {count: 'exact', head: true})),
    safeCount(service.from('submissions').select('*', {count: 'exact', head: true}).eq('status', 'submitted')),
    safeCount(service.from('evaluations').select('*', {count: 'exact', head: true}).eq('submitted', true)),
    safeCount(service.from('team_attendance').select('*', {count: 'exact', head: true})),
    safeCount(service.from('round_feedbacks').select('*', {count: 'exact', head: true})),
    safeCount(service.from('announcements').select('*', {count: 'exact', head: true})),
    safeCount(service.from('support_tickets').select('*', {count: 'exact', head: true})),
    service.from('registration_payments').select('amount_paise').not('paid_at', 'is', null),
  ]);

  let payments_count = 0;
  let revenue_paise = 0;
  if (!paymentsRes.error && Array.isArray(paymentsRes.data)) {
    payments_count = paymentsRes.data.length;
    for (const row of paymentsRes.data) revenue_paise += Number(row.amount_paise || 0);
  }

  return {
    participants,
    judges,
    attendance_markers,
    teams,
    team_members,
    problems,
    problem_selections,
    rounds,
    submissions,
    evaluations,
    check_ins,
    feedbacks,
    announcements,
    support_tickets,
    payments_count,
    revenue_paise,
  };
}

export async function loadEventLibraryFolders(): Promise<{
  folders: EventLibraryFolder[];
  migrationMissing: boolean;
}> {
  const service = adminClient();
  const [libRes, liveSettingsRes] = await Promise.all([
    service
      .from('event_library')
      .select('id,name,slug,status,settings,stats,created_at,updated_at,archived_at')
      .order('updated_at', {ascending: false}),
    service.from('event_settings').select('*').eq('id', true).maybeSingle(),
  ]);

  if (libRes.error) {
    if (['42P01', 'PGRST205'].includes(libRes.error.code || '')) {
      return {folders: [], migrationMissing: true};
    }
    throw new Error('Could not load event library: ' + libRes.error.message);
  }

  const rows = (libRes.data || []) as AnyRow[];
  const hasLive = rows.some((r) => r.status === 'live');
  const liveStats = hasLive ? await computeLiveStats() : null;
  const liveSettings = !liveSettingsRes.error && liveSettingsRes.data ? liveSettingsRes.data : null;

  const folders: EventLibraryFolder[] = rows
    .map((row) => {
      const isLive = row.status === 'live';
      return {
        id: String(row.id),
        name: String(row.name || 'Untitled event'),
        slug: String(row.slug || 'event'),
        status: (isLive ? 'live' : 'completed') as EventLibraryStatus,
        settings: normalizeSettings(isLive && liveSettings ? liveSettings : row.settings, String(row.name || 'Event')),
        stats: isLive && liveStats ? liveStats : normalizeStats(row.stats),
        createdAt: String(row.created_at || ''),
        updatedAt: String(row.updated_at || row.created_at || ''),
        archivedAt: row.archived_at ? String(row.archived_at) : null,
      };
    })
    .sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (b.status === 'live' && a.status !== 'live') return 1;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });

  return {folders, migrationMissing: false};
}

function buildDetailFromRows(folder: EventLibraryFolder, data: {
  profiles: AnyRow[];
  teams: AnyRow[];
  teamMembers: AnyRow[];
  payments: AnyRow[];
  problems: AnyRow[];
  selections: AnyRow[];
  rounds: AnyRow[];
  attendance: AnyRow[];
  submissions: AnyRow[];
  evaluations: AnyRow[];
  feedbacks: AnyRow[];
  announcements: AnyRow[];
  supportTickets: AnyRow[];
}): EventLibraryFolderDetail {
  const problemTitleById = new Map<string, string>();
  for (const p of data.problems) problemTitleById.set(String(p.id), String(p.title || 'Problem'));

  const selectionByTeam = new Map<string, string>();
  const selectionCountByProblem = new Map<string, number>();
  for (const sel of data.selections) {
    const pid = String(sel.problem_id);
    selectionByTeam.set(String(sel.team_id), pid);
    selectionCountByProblem.set(pid, (selectionCountByProblem.get(pid) ?? 0) + 1);
  }

  const membersByTeam = new Map<string, AnyRow[]>();
  for (const m of data.teamMembers) {
    const tid = String(m.team_id);
    const list = membersByTeam.get(tid) ?? [];
    list.push(m);
    membersByTeam.set(tid, list);
  }

  const checkedInTeams = new Set(data.attendance.map((a) => String(a.team_id)));
  const paidTeams = new Set(data.payments.filter((p) => Boolean(p.paid_at)).map((p) => String(p.team_id)));

  const teams: EventFolderTeamRow[] = data.teams
    .slice()
    .sort((a, b) => Number(a.number || 0) - Number(b.number || 0))
    .map((t) => {
      const tid = String(t.id);
      const roster = membersByTeam.get(tid) ?? [];
      const pid = selectionByTeam.get(tid);
      return {
        id: tid,
        code: 'HACK-' + String(t.number ?? 0).padStart(4, '0'),
        name: String(t.name || 'Team'),
        kind: String(t.kind || 'team'),
        status: String(t.status || 'pending'),
        avatar: t.avatar ? String(t.avatar) : null,
        memberCount: roster.length,
        members: roster.map((m) => ({
          name: String(m.name || ''),
          email: String(m.email || ''),
          college: String(m.college || ''),
          department: String(m.department || ''),
        })),
        problemTitle: pid ? problemTitleById.get(pid) ?? null : null,
        checkedIn: checkedInTeams.has(tid),
        paid: paidTeams.has(tid),
      };
    });

  const toPerson = (p: AnyRow): EventFolderPersonRow => ({
    id: String(p.id),
    name: String(p.name || ''),
    email: String(p.email || ''),
    phone: String(p.phone || ''),
    role: String(p.role || 'participant'),
    designation: p.designation ? String(p.designation) : null,
    organization: p.organization ? String(p.organization) : null,
    active: Boolean(p.active),
  });

  const participants = data.profiles.filter((p) => p.role === 'participant').map(toPerson);
  const judges = data.profiles.filter((p) => p.role === 'judge').map(toPerson);
  const attendanceMarkers = data.profiles.filter((p) => p.role === 'attendance').map(toPerson);

  const problems: EventFolderProblemRow[] = data.problems.map((p) => ({
    id: String(p.id),
    title: String(p.title || 'Untitled'),
    category: String(p.category || ''),
    capacity: Number(p.capacity || 0),
    selectedCount: selectionCountByProblem.get(String(p.id)) ?? 0,
    published: Boolean(p.published),
  }));

  const subsByRound = new Map<string, number>();
  for (const s of data.submissions) {
    if (s.status !== 'submitted') continue;
    const rid = String(s.round_id);
    subsByRound.set(rid, (subsByRound.get(rid) ?? 0) + 1);
  }
  const evalsByRound = new Map<string, number>();
  for (const e of data.evaluations) {
    if (!e.submitted) continue;
    const rid = String(e.round_id);
    evalsByRound.set(rid, (evalsByRound.get(rid) ?? 0) + 1);
  }

  const rounds: EventFolderRoundRow[] = data.rounds
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
    .map((r) => ({
      id: String(r.id),
      name: String(r.name || 'Round'),
      position: Number(r.position || 0),
      maxMarks: Number(r.max_marks || 0),
      deadline: r.deadline ? String(r.deadline) : null,
      submissionsCount: subsByRound.get(String(r.id)) ?? 0,
      evaluationsCount: evalsByRound.get(String(r.id)) ?? 0,
      completed: Boolean(r.completed),
    }));

  const announcements: EventFolderAnnouncementRow[] = data.announcements
    .slice()
    .sort((a, b) => Date.parse(String(b.created_at || '')) - Date.parse(String(a.created_at || '')))
    .map((a) => ({
      id: String(a.id),
      title: String(a.title || ''),
      priority: String(a.priority || 'normal'),
      audience: String(a.audience || 'all'),
      published: Boolean(a.published),
      createdAt: String(a.created_at || ''),
    }));

  return {
    folder,
    teams,
    participants,
    judges,
    attendanceMarkers,
    problems,
    rounds,
    announcements,
    supportTicketsCount: data.supportTickets.length,
    feedbacksCount: data.feedbacks.length,
    submissionsCount: data.submissions.filter((s) => s.status === 'submitted').length,
    evaluationsCount: data.evaluations.filter((e) => Boolean(e.submitted)).length,
  };
}

async function safeRows(
  promise: PromiseLike<{data: AnyRow[] | null; error: {code?: string} | null}>,
): Promise<AnyRow[]> {
  const res = await promise;
  if (res.error || !Array.isArray(res.data)) return [];
  return res.data;
}

export async function loadEventLibraryFolderDetail(folderId: string): Promise<EventLibraryFolderDetail | null> {
  const service = adminClient();
  const rowRes = await service
    .from('event_library')
    .select('id,name,slug,status,settings,snapshot,stats,created_at,updated_at,archived_at')
    .eq('id', folderId)
    .maybeSingle();

  if (rowRes.error || !rowRes.data) return null;
  const row = rowRes.data as AnyRow;
  const isLive = row.status === 'live';

  if (isLive) {
    const [
      settingsRes,
      liveStats,
      profiles,
      teams,
      teamMembers,
      payments,
      problems,
      selections,
      rounds,
      attendance,
      submissions,
      evaluations,
      feedbacks,
      announcements,
      supportTickets,
    ] = await Promise.all([
      service.from('event_settings').select('*').eq('id', true).maybeSingle(),
      computeLiveStats(),
      safeRows(service.from('profiles').select('id,name,email,phone,role,designation,organization,active').neq('role', 'admin')),
      safeRows(service.from('teams').select('id,number,name,kind,status,avatar')),
      safeRows(service.from('team_members').select('team_id,name,email,college,department')),
      safeRows(service.from('registration_payments').select('team_id,paid_at,amount_paise')),
      safeRows(service.from('problem_statements').select('id,title,category,capacity,published')),
      safeRows(service.from('problem_selections').select('team_id,problem_id')),
      safeRows(service.from('rounds').select('id,name,position,max_marks,deadline,completed')),
      safeRows(service.from('team_attendance').select('team_id')),
      safeRows(service.from('submissions').select('id,round_id,status')),
      safeRows(service.from('evaluations').select('id,round_id,submitted')),
      safeRows(service.from('round_feedbacks').select('id')),
      safeRows(service.from('announcements').select('id,title,priority,audience,published,created_at')),
      safeRows(service.from('support_tickets').select('id')),
    ]);

    const folder: EventLibraryFolder = {
      id: String(row.id),
      name: String(row.name || 'Event'),
      slug: String(row.slug || 'event'),
      status: 'live',
      settings: normalizeSettings(settingsRes.data ?? row.settings, String(row.name || 'Event')),
      stats: liveStats,
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || row.created_at || ''),
      archivedAt: null,
    };

    return buildDetailFromRows(folder, {
      profiles,
      teams,
      teamMembers,
      payments,
      problems,
      selections,
      rounds,
      attendance,
      submissions,
      evaluations,
      feedbacks,
      announcements,
      supportTickets,
    });
  }

  const snap = (row.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {}) as AnyRow;
  const arr = (key: string): AnyRow[] => (Array.isArray(snap[key]) ? (snap[key] as AnyRow[]) : []);
  const folder: EventLibraryFolder = {
    id: String(row.id),
    name: String(row.name || 'Event'),
    slug: String(row.slug || 'event'),
    status: 'completed',
    settings: normalizeSettings(snap.event_settings ?? row.settings, String(row.name || 'Event')),
    stats: normalizeStats(row.stats),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || row.created_at || ''),
    archivedAt: row.archived_at ? String(row.archived_at) : null,
  };

  return buildDetailFromRows(folder, {
    profiles: arr('profiles'),
    teams: arr('teams'),
    teamMembers: arr('team_members'),
    payments: arr('registration_payments'),
    problems: arr('problem_statements'),
    selections: arr('problem_selections'),
    rounds: arr('rounds'),
    attendance: arr('team_attendance'),
    submissions: arr('submissions'),
    evaluations: arr('evaluations'),
    feedbacks: arr('round_feedbacks'),
    announcements: arr('announcements'),
    supportTickets: arr('support_tickets'),
  });
}
