export type TeamAvatar = {
  id: string;
  name: string;
  src: string;
};

export const TEAM_AVATARS: TeamAvatar[];
export const TEAM_AVATAR_IDS: string[];
export const DEFAULT_TEAM_AVATAR: string;
export function isValidTeamAvatar(id: unknown): id is string;
export function getTeamAvatar(id?: string | null): TeamAvatar;
