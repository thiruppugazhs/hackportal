'use client';

import {Crown} from 'lucide-react';
import PodiumCelebration from '@/components/podium-celebration';
import {getTeamAvatar} from '@/lib/team-avatars.mjs';

export type PodiumEntry = {
  slot?: 1 | 2 | 3;
  id: string;
  name: string;
  code?: string;
  avatar?: string | null;
  rank: number;
  total: number;
};

type LeaderboardPodiumProps = {
  entries: PodiumEntry[];
  revealedPlaces?: (1 | 2 | 3)[];
  adminRevealedPlaces?: (1 | 2 | 3)[];
  title?: string;
  subtitle?: string;
  interactive?: boolean;
  onSelectTeam?: (teamId: string) => void;
};

const SLOTS = [
  {index: 1, place: 2, tier: 'silver', ordinal: '2nd Place'},
  {index: 0, place: 1, tier: 'gold', ordinal: '1st Place'},
  {index: 2, place: 3, tier: 'bronze', ordinal: '3rd Place'},
] as const;

export default function LeaderboardPodium({
  entries,
  revealedPlaces,
  adminRevealedPlaces,
  title = 'Top Three',
  subtitle = '',
  interactive = false,
  onSelectTeam,
}: LeaderboardPodiumProps) {
  const hasExplicitSlots = entries.some((item) => item.slot !== undefined);
  const showPoppers = !revealedPlaces || revealedPlaces.length > 0;
  const burstKey = (revealedPlaces ?? adminRevealedPlaces ?? []).join('-');

  if (!entries.length && (!revealedPlaces || revealedPlaces.length === 0)) return null;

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
        {showPoppers && <PodiumCelebration key={burstKey} />}
      </div>

      <div className="podium-arena">
        {SLOTS.map(({index, place, tier, ordinal}) => {
          const isLocked = revealedPlaces ? !revealedPlaces.includes(place) : false;
          if (isLocked) {
            return (
              <div
                key={`mystery-${place}`}
                className={`podium-column podium-column-${tier} is-mystery`}
                aria-label={`${ordinal}, to be revealed`}
              >
                <div className="podium-crest-wrap">
                  <div className="podium-mystery-crest" aria-hidden="true">?</div>
                </div>
                <div className="podium-team-meta">
                  <strong className="podium-team-name podium-mystery-title">{ordinal}</strong>
                  <span className="podium-team-code">To be revealed</span>
                </div>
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

          const entry = hasExplicitSlots
            ? entries.find((item) => item.slot === place)
            : entries[index];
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
          const avatar = getTeamAvatar(entry.avatar);
          const isLiveToParticipants = adminRevealedPlaces ? adminRevealedPlaces.includes(place) : false;

          const content = (
            <>
              <div className="podium-crest-wrap">
                {place === 1 && (
                  <span className="podium-crown" aria-hidden="true">
                    <Crown size={22} strokeWidth={2.1} />
                  </span>
                )}
                <div className="podium-avatar-badge">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatar.src}
                    alt={`${entry.name} — ${avatar.name} avatar`}
                    className="podium-avatar-img"
                  />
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
                  {adminRevealedPlaces && (
                    <span className={'podium-reveal-status' + (isLiveToParticipants ? ' is-live' : '')}>
                      {isLiveToParticipants ? 'Revealed' : 'Hidden'}
                    </span>
                  )}
                  {clickable && <span className="podium-edit-hint">Edit scores</span>}
                </div>
              </div>
            </>
          );

          if (clickable) {
            return (
              <button
                key={`${place}-${entry.id}`}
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
              key={`${place}-${entry.id}`}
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
        {subtitle && <p>{subtitle}</p>}
      </footer>
    </section>
  );
}
