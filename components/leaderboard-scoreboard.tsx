'use client';

import {EmptyState} from './ui';
import TeamAvatar from './team-avatar';

export type ScoreboardRow = {
  id: string;
  rank: number | null;
  name: string;
  code?: string;
  avatar?: string | null;
  scores: {
    value: number | null;
    overridden?: boolean;
  }[];
  total: number | null;
};

type LeaderboardScoreboardProps = {
  roundNames: string[];
  totalLabel?: string;
  showTotal?: boolean;
  rows: ScoreboardRow[];
  emptyMessage?: string;
  onSelectTeam?: (teamId: string) => void;
};

function formatRank(rank: number | null): string {
  if (rank === null || rank === undefined) return '—';
  return String(rank).padStart(2, '0');
}

export default function LeaderboardScoreboard({
  roundNames,
  totalLabel = 'Total',
  showTotal = true,
  rows,
  emptyMessage = 'No teams yet.',
  onSelectTeam,
}: LeaderboardScoreboardProps) {
  const roundCols = roundNames.map(() => (showTotal ? 'minmax(0, 0.85fr)' : 'minmax(0, 0.95fr)')).join(' ');
  const colTemplate = `minmax(48px, 0.55fr) minmax(0, 2.2fr) ${roundCols} ${showTotal ? 'minmax(0, 0.9fr)' : ''}`.trim().replace(/\s+/g, ' ');
  const interactive = Boolean(onSelectTeam);

  return (
    <section className="scoreboard-wrap" aria-label="Leaderboard standings">
      <div className="scoreboard-inner" role="table" aria-label="Leaderboard standings">
          <div
            className="scoreboard-ribbon scoreboard-header"
            role="row"
            style={{gridTemplateColumns: colTemplate}}
          >
            <span className="sb-cell sb-col-rank" role="columnheader">Ranking</span>
            <span className="sb-cell sb-col-team" role="columnheader">Team</span>
            {roundNames.map((name, idx) => (
              <span key={`${name}-${idx}`} className="sb-cell sb-col-num" role="columnheader">
                {name}
              </span>
            ))}
            {showTotal && (
              <span className="sb-cell sb-col-total" role="columnheader">{totalLabel}</span>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="scoreboard-empty">
              <EmptyState>{emptyMessage}</EmptyState>
            </div>
          ) : (
            <div className="scoreboard-rows" role="rowgroup">
              {rows.map((row) => {
                const cells = (
                  <>
                    <span className="sb-cell sb-col-rank sb-rank-num" role="cell">
                      {formatRank(row.rank)}
                    </span>
                    <span className="sb-cell sb-col-team sb-team-cell" role="cell">
                      <TeamAvatar avatarId={row.avatar} teamName={row.name} size="sm" className="sb-team-avatar" />
                      <span className="sb-team-text">
                        <span className="sb-team-name">{row.name}</span>
                        {row.code && <span className="sb-team-code">{row.code}</span>}
                      </span>
                    </span>
                    {row.scores.map((cell, index) => (
                      <span key={index} className="sb-cell sb-col-num sb-score-num" role="cell">
                        {cell.value !== null && cell.value !== undefined ? (
                          <span
                            className="sb-score-inner"
                            title={cell.overridden ? 'Edited by organizer' : undefined}
                          >
                            {cell.value}
                            {cell.overridden && <span className="sb-edited-dot" aria-label="Edited" />}
                          </span>
                        ) : '—'}
                      </span>
                    ))}
                    {showTotal && (
                      <span className="sb-cell sb-col-total sb-total-num" role="cell">
                        {row.total !== null && row.total !== undefined ? row.total : '—'}
                      </span>
                    )}
                  </>
                );

                if (interactive) {
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className="scoreboard-ribbon scoreboard-row is-clickable"
                      style={{gridTemplateColumns: colTemplate}}
                      aria-haspopup="dialog"
                      onClick={() => onSelectTeam?.(row.id)}
                    >
                      {cells}
                    </button>
                  );
                }

                return (
                  <div
                    key={row.id}
                    className="scoreboard-ribbon scoreboard-row"
                    role="row"
                    style={{gridTemplateColumns: colTemplate}}
                  >
                    {cells}
                  </div>
                );
              })}
            </div>
          )}
      </div>
    </section>
  );
}
