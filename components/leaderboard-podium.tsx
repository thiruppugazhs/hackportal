'use client';

import {Crown,Sparkles} from 'lucide-react';

export type PodiumEntry = {
  id: string;
  name: string;
  code?: string;
  rank: number;
  total: number;
};

type LeaderboardPodiumProps = {
  entries: PodiumEntry[];
  title?: string;
  subtitle?: string;
  interactive?: boolean;
  onSelectTeam?: (teamId: string) => void;
};

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'T'
  );
}

const SLOTS = [
  {index: 1, place: 2, tier: 'silver'},
  {index: 0, place: 1, tier: 'gold'},
  {index: 2, place: 3, tier: 'bronze'},
] as const;

export default function LeaderboardPodium({
  entries,
  title = 'Top Three',
  subtitle = 'Leading teams on the leaderboard',
  interactive = false,
  onSelectTeam,
}: LeaderboardPodiumProps) {
  if (!entries.length) return null;

  return (
    <section className="podium-stage" aria-label="Top three leaderboard podium">
      <div className="podium-backdrop" aria-hidden="true">
        <span className="podium-beam podium-beam-center" />
        <span className="podium-beam podium-beam-left" />
        <span className="podium-beam podium-beam-right" />
        <span className="podium-mote podium-mote-1" />
        <span className="podium-mote podium-mote-2" />
        <span className="podium-mote podium-mote-3" />
        <span className="podium-mote podium-mote-4" />
        <span className="podium-mote podium-mote-5" />
        <span className="podium-mote podium-mote-6" />
      </div>

      <div className="podium-arena">
        {SLOTS.map(({index, place, tier}) => {
          const entry = entries[index];
          if (!entry) {
            return (
              <div
                key={place}
                className={`podium-column podium-column-${tier} is-vacant`}
                aria-hidden="true"
              >
                <div className="podium-pedestal">
                  <div className="podium-pedestal-top" />
                  <div className="podium-pedestal-body">
                    <span className="podium-medal">
                      <span className="podium-medal-ring">{place}</span>
                    </span>
                  </div>
                </div>
              </div>
            );
          }

          const clickable = Boolean(interactive && onSelectTeam);
          const displayRank = entry.rank ?? place;

          const content = (
            <>
              <div className="podium-crest-wrap">
                {place === 1 && (
                  <span className="podium-crown" aria-hidden="true">
                    <Crown size={22} strokeWidth={2.1} />
                  </span>
                )}
                <div className="podium-crest">
                  <svg
                    className="podium-crest-svg"
                    viewBox="0 0 88 96"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M44 3L82 22V56C82 74 65 87 44 93C23 87 6 74 6 56V22L44 3Z"
                      className="podium-crest-shape"
                      strokeWidth="3"
                    />
                  </svg>
                  <span className="podium-crest-initials">{initialsOf(entry.name)}</span>
                </div>
                <div className="podium-stars" aria-hidden="true">
                  <Sparkles size={13} />
                </div>
              </div>

              <div className="podium-team-meta">
                <strong className="podium-team-name">{entry.name}</strong>
                {entry.code && <span className="podium-team-code">{entry.code}</span>}
                <span className="podium-team-score">
                  <strong>{entry.total}</strong>
                  <small>pts</small>
                </span>
              </div>

              <div className="podium-pedestal">
                <div className="podium-pedestal-top" />
                <div className="podium-pedestal-body">
                  <span className="podium-medal" aria-label={`Rank ${displayRank}`}>
                    <span className="podium-medal-ring">{displayRank}</span>
                  </span>
                  {clickable && <span className="podium-edit-hint">Edit scores</span>}
                </div>
              </div>
            </>
          );

          if (clickable) {
            return (
              <button
                key={entry.id}
                type="button"
                className={`podium-column podium-column-${tier} is-interactive`}
                onClick={() => onSelectTeam?.(entry.id)}
                aria-label={`Rank ${displayRank}, ${entry.name}${entry.code ? ', ' + entry.code : ''}, ${entry.total} points. Click to edit scores.`}
              >
                {content}
              </button>
            );
          }

          return (
            <article
              key={entry.id}
              className={`podium-column podium-column-${tier}`}
              aria-label={`Rank ${displayRank}, ${entry.name}${entry.code ? ', ' + entry.code : ''}, ${entry.total} points`}
            >
              {content}
            </article>
          );
        })}
      </div>

      <footer className="podium-caption">
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </footer>
    </section>
  );
}
