import {adminClient, type db} from '@/lib/supabase';

const dayMs = 86_400_000;
const istOffset = '+05:30';
const istOffsetMs = 19_800_000;

export function defaultReportDates() {
  const today = Date.now() + istOffsetMs;
  return {start: new Date(today - 6 * dayMs).toISOString().slice(0, 10), end: new Date(today).toISOString().slice(0, 10)};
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

type ReportRange = NonNullable<ReturnType<typeof parseReportRange>>;
type ReportClient = Awaited<ReturnType<typeof db>>;
type Metric = {label: string; value: number | string};
export type OverallReport = {range: ReportRange; generatedAt: string; groups: {label: string; metrics: Metric[]}[]};

const metrics = [
  {group: 'Accounts and registrations', label: 'Verified participant accounts created', table: 'profiles', timestamp: 'created_at', filters: {role: 'participant', email_verified: true}},
  {group: 'Accounts and registrations', label: 'Judge accounts created', table: 'profiles', timestamp: 'created_at', filters: {role: 'judge'}},
  {group: 'Accounts and registrations', label: 'Individual registrations started', table: 'teams', timestamp: 'created_at', filters: {kind: 'individual'}},
  {group: 'Accounts and registrations', label: 'Team registrations started', table: 'teams', timestamp: 'created_at', filters: {kind: 'team'}},
  {group: 'Event activity', label: 'Teams checked in', table: 'team_attendance', timestamp: 'checked_in_at'},
  {group: 'Event activity', label: 'Problem statements created', table: 'problem_statements', timestamp: 'created_at'},
  {group: 'Event activity', label: 'Problem selections last recorded', table: 'problem_selections', timestamp: 'created_at'},
  {group: 'Event activity', label: 'Rounds created', table: 'rounds', timestamp: 'created_at'},
  {group: 'Submissions and judging', label: 'Submitted projects last updated', table: 'submissions', timestamp: 'updated_at', filters: {status: 'submitted'}},
  {group: 'Submissions and judging', label: 'Submitted evaluations last updated', table: 'evaluations', timestamp: 'updated_at', filters: {submitted: true}},
  {group: 'Submissions and judging', label: 'Round feedback received', table: 'round_feedbacks', timestamp: 'created_at'},
  {group: 'Communication and activity logs', label: 'Announcements created', table: 'announcements', timestamp: 'created_at'},
  {group: 'Communication and activity logs', label: 'Support tickets opened', table: 'support_tickets', timestamp: 'created_at'},
  {group: 'Communication and activity logs', label: 'Activity log entries recorded', table: 'audit_logs', timestamp: 'created_at'},
];

async function capturedPayments(range: ReportRange) {
  // The gateway table is private. Fetch only the fields needed for the aggregate.
  const payments = adminClient().from('registration_payments');
  const pageSize = 500;
  let cursor: string | undefined;
  let count = 0;
  let sum = BigInt(0);

  for (;;) {
    const query = payments.select('team_id,amount_paise').gte('paid_at', range.since).lt('paid_at', range.until)
      .order('team_id').limit(pageSize);
    const {data, error} = await (cursor ? query.gt('team_id', cursor) : query);
    if (error) throw error;
    for (const payment of data) sum += BigInt(payment.amount_paise);
    count += data.length;
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].team_id;
  }

  const rupees = sum / BigInt(100);
  const paise = String(sum % BigInt(100)).padStart(2, '0');
  return {count, amount: `INR ${rupees.toLocaleString('en-IN')}.${paise}`};
}

export async function loadOverallReport(client: ReportClient, range: ReportRange): Promise<OverallReport> {
  const [payments, counts] = await Promise.all([
    capturedPayments(range),
    Promise.all(metrics.map(async metric => {
      const query = client.from(metric.table).select('*', {count: 'exact', head: true})
        .gte(metric.timestamp, range.since).lt(metric.timestamp, range.until);
      for (const [field, value] of Object.entries(metric.filters ?? {})) query.eq(field, value);
      const {count, error} = await query;
      if (error || count === null) throw error ?? new Error('Report count unavailable');
      return count;
    })),
  ]);
  const groups: OverallReport['groups'] = [];
  metrics.forEach((metric, index) => {
    const last = groups.at(-1);
    const row = {label: metric.label, value: counts[index]};
    if (last?.label === metric.group) last.metrics.push(row);
    else groups.push({label: metric.group, metrics: [row]});
  });
  const registrationsStarted = metrics.reduce((total, metric, index) => metric.table === 'teams' ? total + counts[index] : total, 0);
  groups[0].metrics.splice(2, 0, {label: 'Total registrations started', value: registrationsStarted});
  groups.splice(1, 0, {label: 'Payments', metrics: [
    {label: 'Registration payments captured', value: payments.count},
    {label: 'Gross registration payments captured', value: payments.amount},
  ]});
  return {range, generatedAt: new Date().toISOString(), groups};
}
