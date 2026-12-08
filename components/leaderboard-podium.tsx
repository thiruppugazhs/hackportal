'use client';

import {Crown, Maximize, Minimize} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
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
  const stageRef = useRef<HTMLElement>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState<'native' | 'expanded' | null>(null);
  const hasExplicitSlots = entries.some((item) => item.slot !== undefined);
  const activeRevealed = revealedPlaces ?? [1, 2, 3];
  const showPoppers = activeRevealed.length > 0;
  const burstKey = (adminRevealedPlaces ?? activeRevealed).join('-');

  useEffect(() => {
    function syncFullscreen() {
      const active = document.fullscreenElement === stageRef.current;
      setFullscreen((current) => active ? 'native' : current === 'native' ? null : current);
    }

    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  async function toggleFullscreen() {
    const stage = stageRef.current;
    if (!stage) return;
    if (fullscreen === 'expanded') {
      setFullscreen(null);
      return;
    }
    if (document.fullscreenElement === stage) {
      await document.exitFullscreen();
      return;
    }

    fullscreenButtonRef.current?.focus({preventScroll: true});
    if (typeof stage.requestFullscreen === 'function') {
      try {
        await stage.requestFullscreen();
        return;
      } catch {
        // Use the viewport when the browser declines element fullscreen.
      }
    }
    if (stage.isConnected) setFullscreen('expanded');
  }

  const FullscreenIcon = fullscreen ? Minimize : Maximize;

  return (
    <section
      ref={stageRef}
      className={`podium-stage${fullscreen ? ' is-fullscreen' : ''}${fullscreen === 'expanded' ? ' is-expanded' : ''}`}
      aria-label="Top three leaderboard podium"
      role={fullscreen === 'expanded' ? 'dialog' : undefined}
      aria-modal={fullscreen === 'expanded' || undefined}
      onKeyDown={(event) => {
        if (fullscreen !== 'expanded') return;
        if (event.key === 'Escape') {
          event.preventDefault();
          setFullscreen(null);
          fullscreenButtonRef.current?.focus({preventScroll: true});
        }
        if (event.key === 'Tab') {
          const focusable = event.currentTarget.querySelectorAll('button, [tabindex="0"]');
          const first = focusable.item(0) as HTMLElement | null;
          const last = focusable.item(focusable.length - 1) as HTMLElement | null;
          const edge = event.shiftKey ? first : last;
          if (event.target === edge) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }
      }}
    >
      <button
        ref={fullscreenButtonRef}
        type="button"
        className="podium-fullscreen-toggle"
        aria-label="Fullscreen"
        aria-pressed={Boolean(fullscreen)}
        onClick={toggleFullscreen}
      >
        <FullscreenIcon size={16} aria-hidden="true" />
      </button>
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
        {SLOTS.map(({index, place, tier, ordinal}) => {
          const slotRevealed = activeRevealed.includes(place);
          const entry = slotRevealed
            ? (hasExplicitSlots ? entries.find((item) => item.slot === place) : entries[index])
            : undefined;
          const isRevealed = Boolean(slotRevealed && entry);
          const clickable = Boolean(interactive && onSelectTeam && isRevealed && entry);
          const displayRank = entry?.rank ?? place;
          const avatar = entry ? getTeamAvatar(entry.avatar) : null;

          return (
            <div
              key={place}
              className={`podium-column podium-column-${tier} ${isRevealed ? 'is-revealed' : 'is-empty-pad'}${clickable ? ' is-interactive' : ''}`}
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              onClick={clickable && entry ? () => onSelectTeam?.(entry.id) : undefined}
              onKeyDown={
                clickable && entry
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTeam?.(entry.id);
                      }
                    }
                  : undefined
              }
              aria-label={
                isRevealed && entry
                  ? `Rank ${displayRank}, ${entry.name}${entry.code ? ', ' + entry.code : ''}, ${entry.total} points${clickable ? '. Click to edit scores.' : ''}`
                  : `${ordinal}, waiting to be revealed`
              }
            >
              <div className="podium-winner-slot" aria-hidden={!isRevealed}>
                {isRevealed && entry && avatar && (
                  <div className="podium-winner-content">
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
                  </div>
                )}
              </div>

              <div className="podium-pedestal">
                <div className="podium-pedestal-top" />
                <div className="podium-pedestal-body">
                  <span className="podium-medal" aria-label={`Rank ${displayRank}`}>
                    <span className="podium-medal-ring">{displayRank}</span>
                  </span>
                  {!isRevealed && (
                    <span className="podium-pad-label" aria-hidden="true">{place}</span>
                  )}
                  {clickable && <span className="podium-edit-hint">Edit scores</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="podium-caption">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </footer>
      {showPoppers && <PodiumCelebration key={burstKey} />}
    </section>
  );
}
