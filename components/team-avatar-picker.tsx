'use client';

import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Check,Sparkles} from 'lucide-react';
import {TEAM_AVATARS,getTeamAvatar} from '@/lib/team-avatars.mjs';
import {updateTeamAvatar} from '@/app/actions';

type TeamAvatarPickerProps = {
  value: string;
  onChange: (avatarId: string) => void;
  teamName?: string;
  kind?: string;
  disabled?: boolean;
  error?: string;
};

export default function TeamAvatarPicker({
  value,
  onChange,
  teamName,
  kind = 'team',
  disabled = false,
  error,
}: TeamAvatarPickerProps) {
  const selected = getTeamAvatar(value);
  const displayName = (teamName || '').trim() || (kind === 'individual' ? 'Your participant profile' : 'Your hackathon team');

  return (
    <div className="avatar-picker stack">
      <div className="avatar-preview-card">
        <div className="avatar-preview-badge">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={selected.src}
            alt={`${selected.name} preview`}
            className="team-avatar-img"
          />
        </div>
        <div className="avatar-preview-copy">
          <span className="avatar-preview-eyebrow">
            <Sparkles size={13} aria-hidden="true" /> Selected team identity
          </span>
          <strong>{displayName}</strong>
          <p className="muted">
            {selected.name} · Shown on your team profile, dashboard, and leaderboard podium
          </p>
        </div>
      </div>

      <div
        className="avatar-grid"
        role="radiogroup"
        aria-label="Choose a team avatar"
      >
        {TEAM_AVATARS.map((avatar) => {
          const active = avatar.id === selected.id;
          return (
            <button
              key={avatar.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              className={'avatar-option' + (active ? ' is-selected' : '')}
              onClick={() => onChange(avatar.id)}
            >
              <span className="avatar-option-art">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatar.src}
                  alt={avatar.name}
                  className="team-avatar-img"
                  loading="lazy"
                  decoding="async"
                />
                {active && (
                  <span className="avatar-option-check" aria-hidden="true">
                    <Check size={13} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="avatar-option-label">{avatar.name}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TeamAvatarEditor({
  currentAvatar,
  teamName,
  kind,
}: {
  currentAvatar?: string | null;
  teamName: string;
  kind: string;
}) {
  const router = useRouter();
  const initial = getTeamAvatar(currentAvatar).id;
  const [selected, setSelected] = useState(initial);
  const [status, setStatus] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, start] = useTransition();
  const changed = selected !== initial;

  function handleSave() {
    if (busy || !changed) return;
    setStatus('');
    setIsError(false);
    start(async () => {
      try {
        const res = await updateTeamAvatar(selected);
        if (!res.ok) {
          setIsError(true);
          setStatus(res.error);
        } else {
          setIsError(false);
          setStatus('Team avatar updated across the portal.');
          router.refresh();
        }
      } catch {
        setIsError(true);
        setStatus('Could not update team avatar. Try again.');
      }
    });
  }

  return (
    <details className="team-avatar-editor">
      <summary>Change team avatar</summary>
      <div className="stack">
        <TeamAvatarPicker
          value={selected}
          onChange={(id) => {
            setSelected(id);
            setStatus('');
            setIsError(false);
          }}
          teamName={teamName}
          kind={kind}
          disabled={busy}
        />
        {status && (
          <p className={isError ? 'error' : 'muted'} role={isError ? 'alert' : 'status'}>
            {status}
          </p>
        )}
        <div className="row" style={{justifyContent: 'flex-end'}}>
          <button
            type="button"
            className="btn"
            disabled={busy || !changed}
            aria-busy={busy}
            onClick={handleSave}
          >
            {busy ? 'Saving…' : 'Save avatar'}
          </button>
        </div>
      </div>
    </details>
  );
}
