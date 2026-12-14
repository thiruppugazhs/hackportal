export type RegistrationGroupInvite = {
  revision: string;
  invite_url: string;
  enabled: boolean;
};

export function normalizeGroupInviteLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 1500) {
      return url.href;
    }
  } catch {}
  return null;
}
