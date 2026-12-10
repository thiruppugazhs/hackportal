import {adminClient, type db} from '@/lib/supabase';

const dayMs = 86_400_000;
const istOffset = '+05:30';
const istOffsetMs = 19_800_000;

export function defaultReportDates() {
  const today = Date.now() + istOffsetMs;
  return {
    start: new Date(today - 6 * dayMs).toISOString().slice(0, 10),
    end: new Date(today).toISOString().slice(0, 10),
  };
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseReportRange(start: string, end: string) {
  if (!isCalendarDate(start) || !isCalendarDate(end) || start > end) return null;
  const since = new Date(start + 'T00:00:00' + istOffset);
  const until = new Date(Date.parse(end + 'T00:00:00' + istOffset) + dayMs);
  return {start, end, since: since.toISOString(), until: until.toISOString()};
}

export type ReportRange = NonNullable<ReturnType<typeof parseReportRange>>;
type ReportClient = Awaited<ReturnType<typeof db>>;
export type ReportMetric = {label: string; value: number | string};
export type ReportGroup = {label: string; metrics: ReportMetric[]};

export type DailyPoint = {
  date: string;
  label: string;
  accounts: number;
  registrations: number;
  payments: number;
  revenueRupees: number;
  checkIns: number;
  submissions: number;
  evaluations: number;
  activity: number;
};

export type FunnelStage = {
  stage: string;
  shortLabel: string;
  value: number;
  color: string;
};

export type NamedCount = {
  name: string;
  value: number;
  color?: string;
};

export type RoundActivityPoint = {
  name: string;
  submissions: number;
  evaluations: number;
};

export type ReportSummary = {
  verifiedParticipants: number;
  judgesCreated: number;
  totalRegistrations: number;
  individualRegistrations: number;
  teamRegistrations: number;
  paymentsCaptured: number;
  grossRevenuePaise: number;
  grossRevenueRupees: number;
  grossRevenueFormatted: string;
  teamsCheckedIn: number;
  problemStatementsCreated: number;
  problemSelections: number;
  roundsCreated: number;
  submissionsUpdated: number;
  evaluationsSubmitted: number;
  feedbacksReceived: number;
  announcementsCreated: number;
  supportTicketsOpened: number;
  activityLogEntries: number;
};

export type OverallReport = {
  range: ReportRange;
  generatedAt: string;
  granularity: 'day' | 'week';
  groups: ReportGroup[];
  summary: ReportSummary;
  dailySeries: DailyPoint[];
  funnel: FunnelStage[];
  participationSplit: NamedCount[];
  moduleActivity: NamedCount[];
  topProblems: NamedCount[];
  roundActivity: RoundActivityPoint[];
};

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export function isoToIstDateKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + istOffsetMs).toISOString().slice(0, 10);
}

export function formatInrFromPaise(paiseTotal: bigint): string {
  const rupees = paiseTotal / BigInt(100);
  const paise = String(paiseTotal % BigInt(100)).padStart(2, '0');
  return `INR ${rupees.toLocaleString('en-IN')}.${paise}`;
}

export function buildTimeBuckets(range: ReportRange): {
  granularity: 'day' | 'week';
  buckets: DailyPoint[];
  resolveKey: (iso: string) => string | null;
} {
  const startMs = Date.parse(range.start + 'T00:00:00Z');
  const endMs = Date.parse(range.end + 'T00:00:00Z');
  const totalDays = Math.max(1, Math.round((endMs - startMs) / dayMs) + 1);
  const granularity: 'day' | 'week' = totalDays > 45 ? 'week' : 'day';
  const buckets: DailyPoint[] = [];

  if (granularity === 'day') {
    for (let i = 0; i < totalDays; i += 1) {
      const d = new Date(startMs + i * dayMs);
      const key = d.toISOString().slice(0, 10);
      buckets.push({
        date: key,
        label: shortDateFormatter.format(d),
        accounts: 0,
        registrations: 0,
        payments: 0,
        revenueRupees: 0,
        checkIns: 0,
        submissions: 0,
        evaluations: 0,
        activity: 0,
      });
    }
    return {
      granularity,
      buckets,
      resolveKey: (iso: string) => isoToIstDateKey(iso),
    };
  }

  for (let offset = 0; offset < totalDays; offset += 7) {
    const d = new Date(startMs + offset * dayMs);
    const key = d.toISOString().slice(0, 10);
    buckets.push({
      date: key,
      label: shortDateFormatter.format(d),
      accounts: 0,
      registrations: 0,
      payments: 0,
      revenueRupees: 0,
      checkIns: 0,
      submissions: 0,
      evaluations: 0,
      activity: 0,
    });
  }
  return {
    granularity,
    buckets,
    resolveKey: (iso: string) => {
      const key = isoToIstDateKey(iso);
      if (!key) return null;
      const ms = Date.parse(key + 'T00:00:00Z');
      if (Number.isNaN(ms) || ms < startMs || ms > endMs) return null;
      const idx = Math.floor((ms - startMs) / (7 * dayMs));
      return buckets[idx]?.date ?? null;
    },
  };
}

async function fetchPaymentsInRange(range: ReportRange) {
  const payments = adminClient().from('registration_payments');
  const pageSize = 500;
  let cursor: string | undefined;
  const rows: {team_id: string; paid_at: string; amount_paise: number}[] = [];

  for (;;) {
    const query = payments
      .select('team_id,paid_at,amount_paise')
      .gte('paid_at', range.since)
      .lt('paid_at', range.until)
      .order('team_id')
      .limit(pageSize);
    const {data, error} = await (cursor ? query.gt('team_id', cursor) : query);
    if (error) {
      if (['42P01', 'PGRST205'].includes(error.code || '')) return [];
      throw error;
    }
    if (!data || data.length === 0) break;
    for (const row of data) {
      rows.push({
        team_id: String(row.team_id),
        paid_at: String(row.paid_at),
        amount_paise: Number(row.amount_paise || 0),
      });
    }
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].team_id;
  }
  return rows;
}

async function safeSelect<T>(
  promise: PromiseLike<{data: T[] | null; error: {code?: string; message?: string} | null}>,
  optional = false,
): Promise<T[]> {
  const {data, error} = await promise;
  if (error) {
    if (optional && ['42P01', 'PGRST205'].includes(error.code || '')) return [];
    throw new Error(error.message || 'Report query failed');
  }
  return data ?? [];
}

export async function loadOverallReport(client: ReportClient, range: ReportRange): Promise<OverallReport> {
  const [
    paymentRows,
    profileRows,
    teamRows,
    attendanceRows,
    allProblems,
    selectionRows,
    allRounds,
    submissionRows,
    evaluationRows,
    feedbackRows,
    announcementRows,
    supportRows,
    auditRows,
  ] = await Promise.all([
    fetchPaymentsInRange(range),
    safeSelect<{created_at: string; role: string; email_verified: boolean | null}>(
      client
        .from('profiles')
        .select('created_at,role,email_verified')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
    ),
    safeSelect<{created_at: string; kind: string | null}>(
      client
        .from('teams')
        .select('created_at,kind')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
    ),
    safeSelect<{checked_in_at: string}>(
      client
        .from('team_attendance')
        .select('checked_in_at')
        .gte('checked_in_at', range.since)
        .lt('checked_in_at', range.until),
      true,
    ),
    safeSelect<{id: string; title: string | null; created_at: string}>(
      client.from('problem_statements').select('id,title,created_at'),
    ),
    safeSelect<{problem_id: string; created_at: string}>(
      client
        .from('problem_selections')
        .select('problem_id,created_at')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
    ),
    safeSelect<{id: string; name: string | null; position: number | null; created_at: string}>(
      client.from('rounds').select('id,name,position,created_at'),
    ),
    safeSelect<{round_id: string; updated_at: string}>(
      client
        .from('submissions')
        .select('round_id,updated_at')
        .eq('status', 'submitted')
        .gte('updated_at', range.since)
        .lt('updated_at', range.until),
    ),
    safeSelect<{round_id: string; updated_at: string}>(
      client
        .from('evaluations')
        .select('round_id,updated_at')
        .eq('submitted', true)
        .gte('updated_at', range.since)
        .lt('updated_at', range.until),
    ),
    safeSelect<{created_at: string}>(
      client
        .from('round_feedbacks')
        .select('created_at')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
      true,
    ),
    safeSelect<{created_at: string}>(
      client
        .from('announcements')
        .select('created_at')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
    ),
    safeSelect<{created_at: string}>(
      client
        .from('support_tickets')
        .select('created_at')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
      true,
    ),
    safeSelect<{created_at: string}>(
      client
        .from('audit_logs')
        .select('created_at')
        .gte('created_at', range.since)
        .lt('created_at', range.until),
    ),
  ]);

  const {granularity, buckets, resolveKey} = buildTimeBuckets(range);
  const bucketMap = new Map(buckets.map((b) => [b.date, b]));

  let verifiedParticipants = 0;
  let judgesCreated = 0;
  for (const p of profileRows) {
    if (p.role === 'participant' && p.email_verified) {
      verifiedParticipants += 1;
      const key = resolveKey(p.created_at);
      if (key && bucketMap.has(key)) bucketMap.get(key)!.accounts += 1;
    } else if (p.role === 'judge') {
      judgesCreated += 1;
    }
  }

  let individualRegistrations = 0;
  let teamRegistrations = 0;
  for (const t of teamRows) {
    if (t.kind === 'individual') individualRegistrations += 1;
    else if (t.kind === 'team') teamRegistrations += 1;
    const key = resolveKey(t.created_at);
    if (key && bucketMap.has(key)) bucketMap.get(key)!.registrations += 1;
  }
  const totalRegistrations = individualRegistrations + teamRegistrations;

  let grossPaiseBig = BigInt(0);
  for (const pay of paymentRows) {
    grossPaiseBig += BigInt(Math.round(pay.amount_paise));
    const key = resolveKey(pay.paid_at);
    if (key && bucketMap.has(key)) {
      const bucket = bucketMap.get(key)!;
      bucket.payments += 1;
      bucket.revenueRupees = Number((bucket.revenueRupees + pay.amount_paise / 100).toFixed(2));
    }
  }
  const grossRevenueFormatted = formatInrFromPaise(grossPaiseBig);
  const grossRevenuePaise = Number(grossPaiseBig);
  const grossRevenueRupees = Number((grossRevenuePaise / 100).toFixed(2));

  for (const att of attendanceRows) {
    const key = resolveKey(att.checked_in_at);
    if (key && bucketMap.has(key)) bucketMap.get(key)!.checkIns += 1;
  }

  const sinceMs = Date.parse(range.since);
  const untilMs = Date.parse(range.until);
  const problemTitleById = new Map<string, string>();
  let problemStatementsCreated = 0;
  for (const p of allProblems) {
    problemTitleById.set(p.id, String(p.title || 'Untitled problem'));
    const ms = Date.parse(p.created_at);
    if (!Number.isNaN(ms) && ms >= sinceMs && ms < untilMs) problemStatementsCreated += 1;
  }

  const problemSelectionCounts = new Map<string, number>();
  for (const sel of selectionRows) {
    problemSelectionCounts.set(sel.problem_id, (problemSelectionCounts.get(sel.problem_id) ?? 0) + 1);
  }
  const problemPalette = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6'];
  const topProblems: NamedCount[] = [...problemSelectionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([pid, count], idx) => ({
      name: problemTitleById.get(pid) || 'Problem statement',
      value: count,
      color: problemPalette[idx % problemPalette.length],
    }));

  let roundsCreated = 0;
  const sortedRounds = allRounds.slice().sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  for (const r of sortedRounds) {
    const ms = Date.parse(r.created_at);
    if (!Number.isNaN(ms) && ms >= sinceMs && ms < untilMs) roundsCreated += 1;
  }

  const subsByRound = new Map<string, number>();
  for (const sub of submissionRows) {
    subsByRound.set(sub.round_id, (subsByRound.get(sub.round_id) ?? 0) + 1);
    const key = resolveKey(sub.updated_at);
    if (key && bucketMap.has(key)) bucketMap.get(key)!.submissions += 1;
  }

  const evalsByRound = new Map<string, number>();
  for (const ev of evaluationRows) {
    evalsByRound.set(ev.round_id, (evalsByRound.get(ev.round_id) ?? 0) + 1);
    const key = resolveKey(ev.updated_at);
    if (key && bucketMap.has(key)) bucketMap.get(key)!.evaluations += 1;
  }

  const roundActivity: RoundActivityPoint[] = sortedRounds.map((r) => ({
    name: String(r.name || 'Round'),
    submissions: subsByRound.get(r.id) ?? 0,
    evaluations: evalsByRound.get(r.id) ?? 0,
  }));

  for (const log of auditRows) {
    const key = resolveKey(log.created_at);
    if (key && bucketMap.has(key)) bucketMap.get(key)!.activity += 1;
  }

  const summary: ReportSummary = {
    verifiedParticipants,
    judgesCreated,
    totalRegistrations,
    individualRegistrations,
    teamRegistrations,
    paymentsCaptured: paymentRows.length,
    grossRevenuePaise,
    grossRevenueRupees,
    grossRevenueFormatted,
    teamsCheckedIn: attendanceRows.length,
    problemStatementsCreated,
    problemSelections: selectionRows.length,
    roundsCreated,
    submissionsUpdated: submissionRows.length,
    evaluationsSubmitted: evaluationRows.length,
    feedbacksReceived: feedbackRows.length,
    announcementsCreated: announcementRows.length,
    supportTicketsOpened: supportRows.length,
    activityLogEntries: auditRows.length,
  };

  const groups: ReportGroup[] = [
    {
      label: 'Accounts and registrations',
      metrics: [
        {label: 'Verified participant accounts created', value: summary.verifiedParticipants},
        {label: 'Judge accounts created', value: summary.judgesCreated},
        {label: 'Total registrations started', value: summary.totalRegistrations},
        {label: 'Individual registrations started', value: summary.individualRegistrations},
        {label: 'Team registrations started', value: summary.teamRegistrations},
      ],
    },
    {
      label: 'Payments',
      metrics: [
        {label: 'Registration payments captured', value: summary.paymentsCaptured},
        {label: 'Gross registration payments captured', value: summary.grossRevenueFormatted},
      ],
    },
    {
      label: 'Event activity',
      metrics: [
        {label: 'Teams checked in', value: summary.teamsCheckedIn},
        {label: 'Problem statements created', value: summary.problemStatementsCreated},
        {label: 'Problem selections last recorded', value: summary.problemSelections},
        {label: 'Rounds created', value: summary.roundsCreated},
      ],
    },
    {
      label: 'Submissions and judging',
      metrics: [
        {label: 'Submitted projects last updated', value: summary.submissionsUpdated},
        {label: 'Submitted evaluations last updated', value: summary.evaluationsSubmitted},
        {label: 'Round feedback received', value: summary.feedbacksReceived},
      ],
    },
    {
      label: 'Communication and activity logs',
      metrics: [
        {label: 'Announcements created', value: summary.announcementsCreated},
        {label: 'Support tickets opened', value: summary.supportTicketsOpened},
        {label: 'Activity log entries recorded', value: summary.activityLogEntries},
      ],
    },
  ];

  const funnel: FunnelStage[] = [
    {stage: 'Verified accounts', shortLabel: 'Accounts', value: summary.verifiedParticipants, color: '#6366f1'},
    {stage: 'Registrations started', shortLabel: 'Registered', value: summary.totalRegistrations, color: '#8b5cf6'},
    {stage: 'Payments captured', shortLabel: 'Paid', value: summary.paymentsCaptured, color: '#10b981'},
    {stage: 'Teams checked in', shortLabel: 'Checked in', value: summary.teamsCheckedIn, color: '#06b6d4'},
    {stage: 'Projects submitted', shortLabel: 'Submitted', value: summary.submissionsUpdated, color: '#f59e0b'},
    {stage: 'Evaluations done', shortLabel: 'Evaluated', value: summary.evaluationsSubmitted, color: '#f43f5e'},
  ];

  const participationSplit: NamedCount[] = [
    {name: 'Team registrations', value: summary.teamRegistrations, color: '#6366f1'},
    {name: 'Individual registrations', value: summary.individualRegistrations, color: '#f59e0b'},
  ];

  const moduleActivity: NamedCount[] = [
    {name: 'Check-ins', value: summary.teamsCheckedIn, color: '#06b6d4'},
    {name: 'Selections', value: summary.problemSelections, color: '#6366f1'},
    {name: 'Submissions', value: summary.submissionsUpdated, color: '#10b981'},
    {name: 'Evaluations', value: summary.evaluationsSubmitted, color: '#8b5cf6'},
    {name: 'Feedbacks', value: summary.feedbacksReceived, color: '#f59e0b'},
    {name: 'Announcements', value: summary.announcementsCreated, color: '#ec4899'},
    {name: 'Support', value: summary.supportTicketsOpened, color: '#f43f5e'},
  ];

  return {
    range,
    generatedAt: new Date().toISOString(),
    granularity,
    groups,
    summary,
    dailySeries: buckets,
    funnel,
    participationSplit,
    moduleActivity,
    topProblems,
    roundActivity,
  };
}
