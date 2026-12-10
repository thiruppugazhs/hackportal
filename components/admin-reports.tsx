'use client';

import {useEffect, useRef, useState} from 'react';
import {
  Activity,
  Award,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Layers,
  Loader2,
  PieChart as PieChartIcon,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {OverallReport} from '@/lib/overall-report';

const PRESETS = [
  {id: '7d', label: 'Last 7 days', days: 7},
  {id: '14d', label: 'Last 14 days', days: 14},
  {id: '30d', label: 'Last 30 days', days: 30},
  {id: '90d', label: 'Last 90 days', days: 90},
] as const;

const GROUP_ACCENTS = ['#6366f1', '#10b981', '#06b6d4', '#f59e0b', '#f43f5e'];

function istPresetRange(days: number): {start: string; end: string} {
  const istNow = Date.now() + 19_800_000;
  const dayMs = 86_400_000;
  return {
    start: new Date(istNow - (days - 1) * dayMs).toISOString().slice(0, 10),
    end: new Date(istNow).toISOString().slice(0, 10),
  };
}

function formatRangeLabel(start: string, end: string): string {
  const fmt = new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
  const s = Date.parse(start + 'T00:00:00Z');
  const e = Date.parse(end + 'T00:00:00Z');
  if (Number.isNaN(s) || Number.isNaN(e)) return `${start} to ${end}`;
  return `${fmt.format(new Date(s))} – ${fmt.format(new Date(e))}`;
}

function pct(part: number, total: number): string {
  if (!total) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

export default function AdminReports({
  initialStart,
  initialEnd,
  initialReport,
}: {
  initialStart: string;
  initialEnd: string;
  initialReport: OverallReport | null;
}) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  const [activePreset, setActivePreset] = useState<string>('7d');
  const [report, setReport] = useState<OverallReport | null>(initialReport);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const firstRender = useRef(true);

  const fetchReport = async (nextStart: string, nextEnd: string) => {
    if (!nextStart || !nextEnd || nextStart > nextEnd) {
      setError('End date must be on or after the start date.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({start: nextStart, end: nextEnd, format: 'json'});
      const res = await fetch(`/api/reports/overall?${qs.toString()}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || 'Could not load report data.');
      }
      const data = (await res.json()) as OverallReport;
      setReport(data);
    } catch (err) {
      if ((err as {name?: string})?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to load report data.');
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  };

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      if (!initialReport) void fetchReport(initialStart, initialEnd);
      return;
    }
    if (start && end && start <= end) {
      const timer = setTimeout(() => void fetchReport(start, end), 180);
      return () => clearTimeout(timer);
    }
  }, [start, end, initialStart, initialEnd, initialReport]);

  const handlePreset = (id: string, days: number) => {
    const next = istPresetRange(days);
    setActivePreset(id);
    setStart(next.start);
    setEnd(next.end);
  };

  const validRange = Boolean(start && end && start <= end);
  const pdfHref = `/api/reports/overall?${new URLSearchParams({start, end, format: 'pdf'}).toString()}`;
  const csvHref = `/api/reports/overall?${new URLSearchParams({start, end, format: 'csv'}).toString()}`;

  const summary = report?.summary;
  const totalSplit = (summary?.teamRegistrations ?? 0) + (summary?.individualRegistrations ?? 0);
  const hasRoundData = Boolean(report?.roundActivity.some((r) => r.submissions > 0 || r.evaluations > 0));
  const hasProblemData = Boolean(report?.topProblems.length);

  return (
    <div className="reports-dashboard stack">
      <section className="card reports-hero-bar" aria-labelledby="overall-report-heading">
        <div className="reports-hero-top">
          <div className="reports-hero-copy">
            <span className="reports-eyebrow">
              <TrendingUp size={14} aria-hidden="true" />
              Analytics & exports · IST
            </span>
            <h2 id="overall-report-heading">Overall hackathon report</h2>
            <p className="muted">
              {formatRangeLabel(start, end)} · Interactive charts with full-color PDF & CSV downloads.
            </p>
          </div>

          <div className="reports-download-actions">
            <a
              className={`btn reports-pdf-btn${validRange ? '' : ' is-disabled'}`}
              href={validRange ? pdfHref : undefined}
              aria-disabled={!validRange}
            >
              <Download size={16} aria-hidden="true" />
              Download PDF
            </a>
            <a
              className={`btn secondary reports-csv-btn${validRange ? '' : ' is-disabled'}`}
              href={validRange ? csvHref : undefined}
              aria-disabled={!validRange}
            >
              <FileSpreadsheet size={16} aria-hidden="true" />
              Download CSV
            </a>
          </div>
        </div>

        <div className="reports-controls-row">
          <div className="reports-preset-pills" role="group" aria-label="Quick date ranges">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`reports-preset-pill${activePreset === preset.id ? ' is-active' : ''}`}
                onClick={() => handlePreset(preset.id, preset.days)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="reports-date-inputs">
            <label className="reports-date-field">
              <span>
                <Calendar size={13} aria-hidden="true" /> Start
              </span>
              <input
                type="date"
                value={start}
                onChange={(event) => {
                  setActivePreset('custom');
                  setStart(event.target.value);
                }}
                required
              />
            </label>
            <label className="reports-date-field">
              <span>
                <Calendar size={13} aria-hidden="true" /> End
              </span>
              <input
                type="date"
                value={end}
                min={start || undefined}
                onChange={(event) => {
                  setActivePreset('custom');
                  setEnd(event.target.value);
                }}
                required
              />
            </label>
            {loading && (
              <span className="reports-loading-pill" role="status">
                <Loader2 size={14} className="spin" aria-hidden="true" />
                Updating…
              </span>
            )}
          </div>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {summary && report && (
        <>
          <section className="reports-kpi-grid" aria-label="Key performance indicators">
            <article className="reports-kpi-card" data-accent="indigo">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Verified participants</span>
                <span className="reports-kpi-icon">
                  <Users size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.verifiedParticipants.toLocaleString('en-IN')}</strong>
              <span className="reports-kpi-sub">
                +{summary.judgesCreated.toLocaleString('en-IN')} judges added
              </span>
            </article>

            <article className="reports-kpi-card" data-accent="violet">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Registrations started</span>
                <span className="reports-kpi-icon">
                  <Layers size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.totalRegistrations.toLocaleString('en-IN')}</strong>
              <span className="reports-kpi-sub">
                {summary.teamRegistrations} team · {summary.individualRegistrations} individual
              </span>
            </article>

            <article className="reports-kpi-card" data-accent="emerald">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Gross revenue captured</span>
                <span className="reports-kpi-icon">
                  <IndianRupee size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.grossRevenueFormatted}</strong>
              <span className="reports-kpi-sub">
                {summary.paymentsCaptured.toLocaleString('en-IN')} payments captured
              </span>
            </article>

            <article className="reports-kpi-card" data-accent="cyan">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Teams checked in</span>
                <span className="reports-kpi-icon">
                  <UserCheck size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.teamsCheckedIn.toLocaleString('en-IN')}</strong>
              <span className="reports-kpi-sub">
                {pct(summary.teamsCheckedIn, summary.totalRegistrations)} of registrations
              </span>
            </article>

            <article className="reports-kpi-card" data-accent="amber">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Submissions & judging</span>
                <span className="reports-kpi-icon">
                  <Award size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.submissionsUpdated.toLocaleString('en-IN')}</strong>
              <span className="reports-kpi-sub">
                {summary.evaluationsSubmitted.toLocaleString('en-IN')} evaluations · {summary.feedbacksReceived} feedbacks
              </span>
            </article>

            <article className="reports-kpi-card" data-accent="rose">
              <div className="reports-kpi-head">
                <span className="reports-kpi-label">Platform activity</span>
                <span className="reports-kpi-icon">
                  <Activity size={18} aria-hidden="true" />
                </span>
              </div>
              <strong className="reports-kpi-value">{summary.activityLogEntries.toLocaleString('en-IN')}</strong>
              <span className="reports-kpi-sub">
                {summary.supportTicketsOpened} support · {summary.announcementsCreated} announcements
              </span>
            </article>
          </section>

          <div className="reports-charts-grid">
            <section className="card reports-chart-card reports-chart-wide">
              <div className="reports-chart-head">
                <div>
                  <h3>Growth & event velocity</h3>
                  <p className="muted">
                    {report.granularity === 'week' ? 'Weekly' : 'Daily'} trend of verified accounts, registrations, submissions, and evaluations
                  </p>
                </div>
                <span className="reports-chart-pill">
                  <TrendingUp size={14} aria-hidden="true" />
                  {report.dailySeries.length} {report.granularity === 'week' ? 'weeks' : 'days'}
                </span>
              </div>
              <div className="reports-chart-wrap" style={{height: 290}}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.dailySeries} margin={{top: 10, right: 16, left: -12, bottom: 0}}>
                    <defs>
                      <linearGradient id="hpGradAccounts" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="hpGradRegs" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="hpGradSubs" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.38} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="hpGradEvals" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.38} />
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" vertical={false} />
                    <XAxis dataKey="label" tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{fontSize: 12, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                        fontSize: 13,
                      }}
                    />
                    <Legend wrapperStyle={{fontSize: 12.5, paddingTop: 10}} />
                    <Area type="monotone" dataKey="accounts" name="Verified accounts" stroke="#6366f1" strokeWidth={2.5} fill="url(#hpGradAccounts)" />
                    <Area type="monotone" dataKey="registrations" name="Registrations" stroke="#f59e0b" strokeWidth={2.5} fill="url(#hpGradRegs)" />
                    <Area type="monotone" dataKey="submissions" name="Submissions" stroke="#10b981" strokeWidth={2.5} fill="url(#hpGradSubs)" />
                    <Area type="monotone" dataKey="evaluations" name="Evaluations" stroke="#f43f5e" strokeWidth={2.5} fill="url(#hpGradEvals)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card reports-chart-card">
              <div className="reports-chart-head">
                <div>
                  <h3>Payments & revenue momentum</h3>
                  <p className="muted">Gross INR collected (bars) and captured payments (line)</p>
                </div>
                <span className="reports-chart-pill is-emerald">
                  <IndianRupee size={13} aria-hidden="true" />
                  {summary.grossRevenueFormatted}
                </span>
              </div>
              <div className="reports-chart-wrap" style={{height: 265}}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={report.dailySeries} margin={{top: 10, right: 12, left: -8, bottom: 0}}>
                    <defs>
                      <linearGradient id="hpGradRev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#06b6d4" stopOpacity={0.75} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" vertical={false} />
                    <XAxis dataKey="label" tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="rev" tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="cnt" orientation="right" allowDecimals={false} tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                        fontSize: 13,
                      }}
                    />
                    <Legend wrapperStyle={{fontSize: 12, paddingTop: 8}} />
                    <Bar yAxisId="rev" dataKey="revenueRupees" name="Revenue (INR)" fill="url(#hpGradRev)" radius={[8, 8, 0, 0]} maxBarSize={36} />
                    <Line yAxisId="cnt" type="monotone" dataKey="payments" name="Payments" stroke="#6366f1" strokeWidth={2.5} dot={{r: 3.5, fill: '#6366f1'}} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card reports-chart-card">
              <div className="reports-chart-head">
                <div>
                  <h3>Event engagement funnel</h3>
                  <p className="muted">Progression across registration, check-in, submission, and evaluation</p>
                </div>
              </div>
              <div className="reports-chart-wrap" style={{height: 265}}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.funnel} layout="vertical" margin={{top: 4, right: 20, left: 10, bottom: 4}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="shortLabel" width={82} tick={{fontSize: 12, fill: '#475569', fontWeight: 600}} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                        fontSize: 13,
                      }}
                    />
                    <Bar dataKey="value" name="Count" radius={[0, 10, 10, 0]} maxBarSize={26}>
                      {report.funnel.map((entry) => (
                        <Cell key={entry.stage} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card reports-chart-card">
              <div className="reports-chart-head">
                <div>
                  <h3>Participation mix</h3>
                  <p className="muted">Team vs individual registrations started in this range</p>
                </div>
                <span className="reports-chart-pill">
                  <PieChartIcon size={13} aria-hidden="true" />
                  {totalSplit} total
                </span>
              </div>
              {totalSplit === 0 ? (
                <div className="reports-chart-empty">
                  <p className="muted">No registrations started in the selected date range.</p>
                </div>
              ) : (
                <div className="reports-donut-layout">
                  <div className="reports-donut-wrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={report.participationSplit}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={58}
                          outerRadius={88}
                          paddingAngle={4}
                        >
                          {report.participationSplit.map((item) => (
                            <Cell key={item.name} fill={item.color || '#6366f1'} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: 12,
                            border: '1px solid rgba(148, 163, 184, 0.3)',
                            fontSize: 13,
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="reports-donut-center" aria-hidden="true">
                      <strong>{totalSplit}</strong>
                      <span>Started</span>
                    </div>
                  </div>
                  <div className="reports-donut-legend">
                    {report.participationSplit.map((item) => (
                      <div key={item.name} className="reports-legend-card">
                        <span className="reports-legend-swatch" style={{background: item.color}} />
                        <div className="reports-legend-copy">
                          <span>{item.name}</span>
                          <strong>
                            {item.value.toLocaleString('en-IN')}{' '}
                            <small>({pct(item.value, totalSplit)})</small>
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="card reports-chart-card">
              <div className="reports-chart-head">
                <div>
                  <h3>Module activity snapshot</h3>
                  <p className="muted">Interactions across check-ins, selections, judging, and support</p>
                </div>
              </div>
              <div className="reports-chart-wrap" style={{height: 250}}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.moduleActivity} margin={{top: 10, right: 12, left: -16, bottom: 4}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" vertical={false} />
                    <XAxis dataKey="name" tick={{fontSize: 11, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                        fontSize: 13,
                      }}
                    />
                    <Bar dataKey="value" name="Total" radius={[10, 10, 0, 0]} maxBarSize={38}>
                      {report.moduleActivity.map((entry) => (
                        <Cell key={entry.name} fill={entry.color || '#6366f1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {(hasRoundData || hasProblemData) && (
              <>
                {hasRoundData && (
                  <section className="card reports-chart-card">
                    <div className="reports-chart-head">
                      <div>
                        <h3>Round submissions vs evaluations</h3>
                        <p className="muted">Activity recorded per round within the selected period</p>
                      </div>
                    </div>
                    <div className="reports-chart-wrap" style={{height: 245}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={report.roundActivity} margin={{top: 8, right: 12, left: -16, bottom: 0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" vertical={false} />
                          <XAxis dataKey="name" tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                          <YAxis allowDecimals={false} tick={{fontSize: 11.5, fill: '#64748b'}} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: 12,
                              border: '1px solid rgba(148, 163, 184, 0.3)',
                              fontSize: 13,
                            }}
                          />
                          <Legend wrapperStyle={{fontSize: 12, paddingTop: 6}} />
                          <Bar dataKey="submissions" name="Submissions" fill="#06b6d4" radius={[8, 8, 0, 0]} maxBarSize={32} />
                          <Bar dataKey="evaluations" name="Evaluations" fill="#8b5cf6" radius={[8, 8, 0, 0]} maxBarSize={32} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                )}

                {hasProblemData && (
                  <section className="card reports-chart-card">
                    <div className="reports-chart-head">
                      <div>
                        <h3>Top selected problem statements</h3>
                        <p className="muted">Most popular challenges selected during this range</p>
                      </div>
                    </div>
                    <div className="reports-problem-bars">
                      {(() => {
                        const maxVal = Math.max(1, ...report.topProblems.map((p) => p.value));
                        return report.topProblems.map((problem) => (
                          <div key={problem.name} className="reports-problem-row">
                            <div className="reports-problem-meta">
                              <span>{problem.name}</span>
                              <strong>{problem.value}</strong>
                            </div>
                            <div className="reports-problem-track">
                              <div
                                className="reports-problem-fill"
                                style={{
                                  width: `${Math.max(6, Math.round((problem.value / maxVal) * 100))}%`,
                                  background: problem.color || '#6366f1',
                                }}
                              />
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>

          <section className="card reports-breakdown-section stack">
            <div className="reports-chart-head">
              <div>
                <h3>Complete metric breakdown</h3>
                <p className="muted">Exact figures included in your downloadable PDF and CSV reports</p>
              </div>
              <span className="reports-chart-pill">
                <FileText size={13} aria-hidden="true" />
                {report.groups.reduce((sum, g) => sum + g.metrics.length, 0)} metrics
              </span>
            </div>
            <div className="reports-groups-grid">
              {report.groups.map((group, idx) => {
                const accent = GROUP_ACCENTS[idx % GROUP_ACCENTS.length];
                const numericMax = Math.max(
                  1,
                  ...group.metrics.map((m) => (typeof m.value === 'number' ? m.value : 0)),
                );
                return (
                  <article
                    key={group.label}
                    className="reports-group-card"
                    style={{borderTopColor: accent}}
                  >
                    <h4 className="reports-group-title">
                      <span className="reports-group-dot" style={{background: accent}} />
                      {group.label}
                    </h4>
                    <ul className="reports-group-list">
                      {group.metrics.map((metric) => {
                        const numVal = typeof metric.value === 'number' ? metric.value : null;
                        const display = numVal !== null ? numVal.toLocaleString('en-IN') : metric.value;
                        const widthPct = numVal !== null && numVal > 0 ? Math.max(6, Math.round((numVal / numericMax) * 100)) : 0;
                        return (
                          <li key={metric.label} className="reports-group-item">
                            <div className="reports-group-item-row">
                              <span>{metric.label}</span>
                              <strong>{display}</strong>
                            </div>
                            {numVal !== null && (
                              <div className="reports-mini-bar">
                                <div style={{width: `${widthPct}%`, background: accent}} />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
