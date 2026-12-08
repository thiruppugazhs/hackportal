'use client';

import {useMemo,useState} from 'react';
import Link from 'next/link';
import {BarChart3,Download,MessageSquareText,Search,Sparkles,Star,TrendingUp} from 'lucide-react';
import {analyzeFeedbacks,difficultyLabel,type DifficultyLevel} from '@/lib/feedback.mjs';
import TeamAvatar from './team-avatar';
import {EmptyState} from './ui';

export type AdminFeedbackItem = {
  id: string;
  round_id: string;
  roundName: string;
  team_id: string;
  teamName: string;
  teamCode: string;
  teamAvatar?: string | null;
  problem_rating: number;
  difficulty_level: DifficultyLevel;
  judge_rating: number;
  hackathon_rating: number;
  platform_rating: number;
  comments: string;
  created_at: string;
  createdLabel: string;
};

export type AdminFeedbackRound = {
  id: string;
  name: string;
  position: number;
};

type AdminFeedbackAnalyticsProps = {
  feedbacks: AdminFeedbackItem[];
  rounds: AdminFeedbackRound[];
  evaluatedPairsByRound: Record<string, number>;
  totalEvaluatedPairs: number;
};

const STAR_COLORS = ['#ef4444', '#f97316', '#eab308', '#84cc16', '#10b981'] as const;
const DIFF_COLORS: Record<DifficultyLevel, string> = {
  very_easy: '#38bdf8',
  easy: '#34d399',
  moderate: '#ffc107',
  hard: '#f97316',
  very_hard: '#ef4444',
};

export default function AdminFeedbackAnalytics({
  feedbacks,
  rounds,
  evaluatedPairsByRound,
  totalEvaluatedPairs,
}: AdminFeedbackAnalyticsProps) {
  const [selectedRound, setSelectedRound] = useState<string>('all');
  const [search, setSearch] = useState('');

  const roundFiltered = useMemo(
    () => (selectedRound === 'all' ? feedbacks : feedbacks.filter((f) => f.round_id === selectedRound)),
    [feedbacks, selectedRound],
  );

  const visibleFeedbacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roundFiltered;
    return roundFiltered.filter(
      (f) =>
        f.teamName.toLowerCase().includes(q) ||
        f.teamCode.toLowerCase().includes(q) ||
        f.roundName.toLowerCase().includes(q) ||
        f.comments.toLowerCase().includes(q) ||
        difficultyLabel(f.difficulty_level).toLowerCase().includes(q),
    );
  }, [roundFiltered, search]);

  const analysis = useMemo(
    () => analyzeFeedbacks(roundFiltered, rounds),
    [roundFiltered, rounds],
  );

  const evaluatedCount = selectedRound === 'all'
    ? totalEvaluatedPairs
    : (evaluatedPairsByRound[selectedRound] ?? 0);

  const responseRate = evaluatedCount > 0
    ? Math.min(100, Math.round((analysis.totalResponses / evaluatedCount) * 100))
    : null;

  const maxDifficultyCount = useMemo(
    () => Math.max(1, ...analysis.difficulty.map((d) => d.count)),
    [analysis.difficulty],
  );

  const exportHref = selectedRound === 'all'
    ? '/api/export/feedbacks'
    : `/api/export/feedbacks?round=${encodeURIComponent(selectedRound)}`;

  return (
    <div className="stack">
      <section className="records-panel feedback-controls-panel" aria-label="Feedback controls">
        <div className="records-toolbar">
          <div className="records-search" role="search" aria-label="Search feedbacks">
            <div className="records-search-field">
              <input
                type="search"
                aria-label="Search feedback by team, round, difficulty, or comment"
                placeholder="Search by team, ID, or comment…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="button" aria-label="Search" tabIndex={-1}>
                <Search size={17} aria-hidden="true" />
              </button>
            </div>
            {search.trim() && (
              <button type="button" className="records-action" onClick={() => setSearch('')}>
                Clear
              </button>
            )}
          </div>

          <div className="leaderboard-toolbar-actions">
            <Link href={exportHref} className="btn secondary">
              <Download size={15} aria-hidden="true" /> Export CSV
            </Link>
          </div>
        </div>

        <div className="leaderboard-publish-options" role="tablist" aria-label="Filter feedback by round">
          <span className="leaderboard-publish-label">Filter round</span>
          <div className="leaderboard-preset-list">
            <button
              type="button"
              role="tab"
              aria-selected={selectedRound === 'all'}
              className={'leaderboard-preset-btn' + (selectedRound === 'all' ? ' is-active' : '')}
              onClick={() => setSelectedRound('all')}
            >
              All rounds ({feedbacks.length})
            </button>
            {rounds.map((round) => {
              const count = feedbacks.filter((f) => f.round_id === round.id).length;
              const active = selectedRound === round.id;
              return (
                <button
                  key={round.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={'leaderboard-preset-btn' + (active ? ' is-active' : '')}
                  onClick={() => setSelectedRound(round.id)}
                >
                  {round.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="feedback-kpi-grid">
        <section className="card feedback-kpi-card">
          <div className="feedback-kpi-top">
            <span className="feedback-kpi-label">Responses received</span>
            <MessageSquareText size={19} className="feedback-kpi-icon" aria-hidden="true" />
          </div>
          <strong className="feedback-kpi-value">{analysis.totalResponses}</strong>
          <p className="muted">
            {responseRate !== null
              ? `${responseRate}% of ${evaluatedCount} evaluated ${evaluatedCount === 1 ? 'team' : 'teams'}`
              : 'Submitted after judge evaluation'}
          </p>
        </section>

        <section className="card feedback-kpi-card">
          <div className="feedback-kpi-top">
            <span className="feedback-kpi-label">Overall satisfaction</span>
            <Star size={19} className="feedback-kpi-icon" aria-hidden="true" />
          </div>
          <strong className="feedback-kpi-value">
            {analysis.totalResponses ? `${analysis.overallAverage.toFixed(2)} / 5` : '—'}
          </strong>
          <p className="muted">{analysis.sentiment}</p>
        </section>

        <section className="card feedback-kpi-card">
          <div className="feedback-kpi-top">
            <span className="feedback-kpi-label">Highest-rated area</span>
            <TrendingUp size={19} className="feedback-kpi-icon" aria-hidden="true" />
          </div>
          <strong className="feedback-kpi-value feedback-kpi-text">
            {analysis.strongestCategory ? analysis.strongestCategory.label : '—'}
          </strong>
          <p className="muted">
            {analysis.strongestCategory
              ? `${analysis.strongestCategory.average.toFixed(2)} / 5 · ${analysis.strongestCategory.positiveRate}% positive`
              : 'Awaiting responses'}
          </p>
        </section>

        <section className="card feedback-kpi-card">
          <div className="feedback-kpi-top">
            <span className="feedback-kpi-label">Most common difficulty</span>
            <BarChart3 size={19} className="feedback-kpi-icon" aria-hidden="true" />
          </div>
          <strong className="feedback-kpi-value feedback-kpi-text">
            {analysis.dominantDifficulty ? analysis.dominantDifficulty.label : '—'}
          </strong>
          <p className="muted">
            {analysis.dominantDifficulty
              ? `${analysis.dominantDifficulty.percent}% of responses (${analysis.dominantDifficulty.count})`
              : 'Awaiting responses'}
          </p>
        </section>
      </div>

      {analysis.totalResponses === 0 ? (
        <section className="card">
          <EmptyState>
            No participant feedbacks submitted yet for this view. Once a judge submits marks for a round, the team automatically receives the compulsory feedback form.
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="card feedback-analysis-card stack" aria-label="Overall feedback analysis">
            <div className="feedback-section-head">
              <span className="feedback-section-icon" aria-hidden="true">
                <Sparkles size={18} />
              </span>
              <div>
                <h2>Overall Feedback Analysis</h2>
                <p className="muted">Automated summary across problem statement, difficulty, judging, hackathon, and platform ratings.</p>
              </div>
            </div>
            <ul className="feedback-insights-list">
              {analysis.highlights.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </section>

          <div className="feedback-charts-grid">
            <section className="card feedback-chart-card stack" aria-label="Category average ratings chart">
              <header className="feedback-chart-header">
                <h3>Category Average Ratings</h3>
                <p className="muted">Average score out of 5 across all four feedback dimensions</p>
              </header>
              <div className="feedback-hbar-chart">
                {analysis.categories.map((cat) => {
                  const pct = Math.max(4, Math.round((cat.average / 5) * 100));
                  return (
                    <div className="feedback-hbar-row" key={cat.key}>
                      <div className="feedback-hbar-meta">
                        <strong>{cat.label}</strong>
                        <span>
                          <b>{cat.average.toFixed(2)}</b> / 5 · {cat.positiveRate}% positive
                        </span>
                      </div>
                      <div className="feedback-hbar-track" role="img" aria-label={`${cat.label}: ${cat.average.toFixed(2)} out of 5`}>
                        <div className="feedback-hbar-fill" style={{width: `${pct}%`}} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card feedback-chart-card stack" aria-label="Difficulty level distribution chart">
              <header className="feedback-chart-header">
                <h3>Problem Difficulty Distribution</h3>
                <p className="muted">How teams rated the round difficulty level</p>
              </header>
              <div className="feedback-vbar-chart">
                {analysis.difficulty.map((diff) => {
                  const heightPct = diff.count > 0 ? Math.max(10, Math.round((diff.count / maxDifficultyCount) * 100)) : 3;
                  return (
                    <div className="feedback-vbar-col" key={diff.key}>
                      <span className="feedback-vbar-count">
                        {diff.count} <small>({diff.percent}%)</small>
                      </span>
                      <div className="feedback-vbar-well">
                        <div
                          className="feedback-vbar-bar"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: DIFF_COLORS[diff.key],
                            opacity: diff.count > 0 ? 1 : 0.25,
                          }}
                          title={`${diff.label}: ${diff.count} (${diff.percent}%)`}
                        />
                      </div>
                      <span className="feedback-vbar-label">{diff.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card feedback-chart-card stack" aria-label="Star rating breakdown chart">
              <header className="feedback-chart-header">
                <h3>Star Rating Breakdown (1★ – 5★)</h3>
                <p className="muted">Percentage split of ratings received per category</p>
              </header>
              <div className="feedback-stacked-list">
                {analysis.categories.map((cat) => (
                  <div className="feedback-stacked-row" key={cat.key}>
                    <div className="feedback-stacked-head">
                      <strong>{cat.label}</strong>
                      <span className="muted">{cat.average.toFixed(2)}★ avg</span>
                    </div>
                    <div className="feedback-stacked-bar" role="img" aria-label={`${cat.label} rating distribution`}>
                      {cat.counts.map((count, idx) => {
                        if (!count) return null;
                        const pct = (count / analysis.totalResponses) * 100;
                        return (
                          <div
                            key={idx}
                            className="feedback-stacked-seg"
                            style={{width: `${pct}%`, backgroundColor: STAR_COLORS[idx]}}
                            title={`${idx + 1}★: ${count} (${Math.round(pct)}%)`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="feedback-legend" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((star) => (
                  <span key={star} className="feedback-legend-item">
                    <span className="feedback-legend-dot" style={{backgroundColor: STAR_COLORS[star - 1]}} />
                    {star}★
                  </span>
                ))}
              </div>
            </section>

            <section className="card feedback-chart-card stack" aria-label="Round comparison chart">
              <header className="feedback-chart-header">
                <h3>Round-by-Round Comparison</h3>
                <p className="muted">Overall and per-category average score for each round</p>
              </header>
              {analysis.byRound.length === 0 ? (
                <p className="muted">No round data available yet.</p>
              ) : (
                <div className="feedback-round-chart">
                  {analysis.byRound.map((r) => (
                    <div className="feedback-round-row" key={r.roundId}>
                      <div className="feedback-round-meta">
                        <strong>{r.roundName}</strong>
                        <span className="muted">
                          {r.count} {r.count === 1 ? 'response' : 'responses'} · <b>{r.average.toFixed(2)}</b> / 5
                        </span>
                      </div>
                      <div className="feedback-hbar-track">
                        <div className="feedback-hbar-fill" style={{width: `${Math.max(4, Math.round((r.average / 5) * 100))}%`}} />
                      </div>
                      <div className="feedback-round-pills">
                        <span>Problem {r.problemAvg.toFixed(1)}★</span>
                        <span>Judge {r.judgeAvg.toFixed(1)}★</span>
                        <span>Hackathon {r.hackathonAvg.toFixed(1)}★</span>
                        <span>Platform {r.platformAvg.toFixed(1)}★</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="records-panel" aria-label="Submitted feedback responses">
            <div className="records-toolbar">
              <h2>Submitted Feedback Responses ({visibleFeedbacks.length})</h2>
            </div>
            {visibleFeedbacks.length === 0 ? (
              <EmptyState>No matching feedback responses.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th>Round</th>
                      <th>Problem</th>
                      <th>Difficulty</th>
                      <th>Judge</th>
                      <th>Hackathon</th>
                      <th>Platform</th>
                      <th>Overall</th>
                      <th>Comments</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFeedbacks.map((item) => {
                      const avg = ((item.problem_rating + item.judge_rating + item.hackathon_rating + item.platform_rating) / 4).toFixed(2);
                      return (
                        <tr key={item.id}>
                          <td>
                            <div className="team-identity-inline">
                              <TeamAvatar avatarId={item.teamAvatar} teamName={item.teamName} size="xs" />
                              <div className="team-list-identity">
                                <span className="team-list-name">{item.teamName}</span>
                                <span className="muted">{item.teamCode}</span>
                              </div>
                            </div>
                          </td>
                          <td>{item.roundName}</td>
                          <td><strong>{item.problem_rating} / 5</strong></td>
                          <td>{difficultyLabel(item.difficulty_level)}</td>
                          <td><strong>{item.judge_rating} / 5</strong></td>
                          <td><strong>{item.hackathon_rating} / 5</strong></td>
                          <td><strong>{item.platform_rating} / 5</strong></td>
                          <td><strong>{avg} / 5</strong></td>
                          <td className="feedback-comment-cell">{item.comments || '—'}</td>
                          <td>{item.createdLabel}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
