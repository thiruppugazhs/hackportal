import {getTeamAvatar} from '@/lib/team-avatars.mjs';

export type TeamAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export default function TeamAvatar({
  avatarId,
  teamName,
  size = 'sm',
  className = '',
}: {
  avatarId?: string | null;
  teamName?: string;
  size?: TeamAvatarSize;
  className?: string;
}) {
  const avatar = getTeamAvatar(avatarId);
  const alt = teamName ? `${teamName} — ${avatar.name} avatar` : `${avatar.name} avatar`;

  return (
    <span className={`team-avatar-frame team-avatar-${size} ${className}`.trim()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatar.src}
        alt={alt}
        className="team-avatar-img"
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}
