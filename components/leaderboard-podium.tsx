'use client';

import type {CSSProperties} from 'react';
import {Crown} from 'lucide-react';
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

type ConfettiSpec = {
  midX: number;
  peakY: number;
  endX: number;
  endY: number;
  midRot: number;
  endRot: number;
  delay: number;
  color: string;
  shape: 'ribbon' | 'streamer' | 'dot' | 'star';
};

const POPPER_CONFETTI: readonly ConfettiSpec[] = [
  {midX: 54, peakY: -175, endX: 98, endY: -78, midRot: 140, endRot: 340, delay: 0.0, color: '#ffc107', shape: 'ribbon'},
  {midX: 92, peakY: -215, endX: 162, endY: -96, midRot: -180, endRot: -410, delay: 0.04, color: '#ff6b6b', shape: 'streamer'},
  {midX: 128, peakY: -190, endX: 218, endY: -65, midRot: 210, endRot: 470, delay: 0.07, color: '#38bdf8', shape: 'ribbon'},
  {midX: 74, peakY: -235, endX: 132, endY: -118, midRot: 120, endRot: 300, delay: 0.02, color: '#fff3b0', shape: 'star'},
  {midX: 152, peakY: -158, endX: 248, endY: -42, midRot: -150, endRot: -360, delay: 0.09, color: '#34d399', shape: 'ribbon'},
  {midX: 44, peakY: -140, endX: 76, endY: -38, midRot: 95, endRot: 240, delay: 0.05, color: '#f472b6', shape: 'dot'},
  {midX: 112, peakY: -242, endX: 194, endY: -122, midRot: 260, endRot: 540, delay: 0.03, color: '#ffd54f', shape: 'streamer'},
  {midX: 168, peakY: -126, endX: 265, endY: -18, midRot: -210, endRot: -450, delay: 0.11, color: '#a78bfa', shape: 'ribbon'},
  {midX: 82, peakY: -155, endX: 145, endY: -44, midRot: 170, endRot: 380, delay: 0.08, color: '#fb923c', shape: 'dot'},
  {midX: 138, peakY: -222, endX: 232, endY: -102, midRot: -120, endRot: -320, delay: 0.06, color: '#fffbeb', shape: 'star'},
  {midX: 62, peakY: -202, endX: 112, endY: -88, midRot: -240, endRot: -500, delay: 0.1, color: '#38bdf8', shape: 'streamer'},
  {midX: 102, peakY: -132, endX: 176, endY: -24, midRot: 190, endRot: 420, delay: 0.12, color: '#ffc107', shape: 'dot'},
  {midX: 184, peakY: -172, endX: 286, endY: -52, midRot: 160, endRot: 390, delay: 0.05, color: '#f472b6', shape: 'ribbon'},
  {midX: 118, peakY: -175, endX: 204, endY: -62, midRot: -195, endRot: -430, delay: 0.13, color: '#34d399', shape: 'star'},
];

function PopperCone({side}: {side: 'left' | 'right'}) {
  const dir = side === 'left' ? 1 : -1;
  const sideDelay = side === 'left' ? 0.45 : 0.65;

  return (
    <div className={`podium-popper podium-popper-${side}`} aria-hidden="true">
      <div
        className="podium-popper-origin"
        style={{'--popper-delay': `${sideDelay}s`} as CSSProperties}
      >
        <span className="podium-popper-flash" />
        {POPPER_CONFETTI.map((piece, idx) => (
          <span
            key={idx}
            className={`podium-confetti podium-confetti-${piece.shape}`}
            style={{
              '--mid-x': `${piece.midX * dir}px`,
              '--peak-y': `${piece.peakY}px`,
              '--end-x': `${piece.endX * dir}px`,
              '--end-y': `${piece.endY}px`,
              '--mid-rot': `${piece.midRot * dir}deg`,
              '--end-rot': `${piece.endRot * dir}deg`,
              '--piece-delay': `${sideDelay + piece.delay}s`,
              '--piece-color': piece.color,
            } as CSSProperties}
          />
        ))}
      </div>

      <svg
        className="podium-popper-svg"
        viewBox="0 0 64 64"
        width="54"
        height="54"
        fill="none"
        style={{'--popper-delay': `${sideDelay}s`} as CSSProperties}
      >
        <defs>
          <linearGradient id={`popperBody-${side}`} x1="8" y1="56" x2="48" y2="16" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#d97706" />
            <stop offset="48%" stopColor="#ffc107" />
            <stop offset="100%" stopColor="#ffe57f" />
          </linearGradient>
        </defs>
        <path
          d="M11 53 L30 14 L50 34 Z"
          fill={`url(#popperBody-${side})`}
          stroke="#fff3b0"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M21 33 L35 43" stroke="#ff6b6b" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M26 23 L43 36" stroke="#38bdf8" strokeWidth="3.6" strokeLinecap="round" />
        <ellipse
          cx="40"
          cy="24"
          rx="14"
          ry="5.2"
          transform="rotate(45 40 24)"
          fill="#1e293b"
          stroke="#ffd54f"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

export default function LeaderboardPodium({
  entries,
  revealedPlaces,
  adminRevealedPlaces,
  title = 'Top Three',
  subtitle = 'Leading teams on the leaderboard',
  interactive = false,
  onSelectTeam,
}: LeaderboardPodiumProps) {
  const hasExplicitSlots = entries.some((item) => item.slot !== undefined);
  const showPoppers = !revealedPlaces || revealedPlaces.length > 0;
  const burstKey = revealedPlaces ? revealedPlaces.join('-') : 'all';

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
      </div>

      {showPoppers && (
        <>
          <PopperCone key={`left-${burstKey}`} side="left" />
          <PopperCone key={`right-${burstKey}`} side="right" />
        </>
      )}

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
        <p>{subtitle}</p>
      </footer>
    </section>
  );
}
