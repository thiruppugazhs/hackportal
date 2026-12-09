export const SUPPORT_CATEGORIES = [
  { id: 'general', label: 'General query' },
  { id: 'registration', label: 'Registration & team' },
  { id: 'problem', label: 'Problem statement' },
  { id: 'submission', label: 'Round submission' },
  { id: 'judging', label: 'Judging & scores' },
  { id: 'technical', label: 'Technical issue' },
];

export const SUPPORT_STATUSES = ['open', 'replied', 'resolved'];

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

const CATEGORY_IDS = new Set(SUPPORT_CATEGORIES.map((c) => c.id));
const STATUS_SET = new Set(SUPPORT_STATUSES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function supportCategoryLabel(category) {
  return SUPPORT_CATEGORIES.find((c) => c.id === category)?.label || 'General query';
}

export function supportStatusLabel(status) {
  if (status === 'replied') return 'Replied';
  if (status === 'resolved') return 'Resolved';
  return 'Open';
}

export function isValidSupportStatus(status) {
  return STATUS_SET.has(String(status || ''));
}

export function validateNewSupportTicket(input) {
  const subject = String(input?.subject ?? '').trim();
  const category = String(input?.category ?? 'general').trim().toLowerCase();
  const message = String(input?.message ?? '').trim();

  if (subject.length < 3 || subject.length > 160) {
    return { error: 'Enter a subject between 3 and 160 characters.' };
  }
  if (!CATEGORY_IDS.has(category)) {
    return { error: 'Choose a valid support category.' };
  }
  if (message.length < 3 || message.length > 2000) {
    return { error: 'Enter a message between 3 and 2,000 characters.' };
  }

  return {
    data: {
      subject,
      category,
      message,
    },
  };
}

export function validateSupportReply(input) {
  const ticketId = String(input?.ticketId ?? '').trim();
  const message = String(input?.message ?? '').trim();

  if (!UUID_RE.test(ticketId)) {
    return { error: 'Invalid support request reference.' };
  }
  if (message.length < 1 || message.length > 2000) {
    return { error: 'Enter a reply between 1 and 2,000 characters.' };
  }

  return {
    data: {
      ticketId,
      message,
    },
  };
}

export function validateAdminName(raw) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100) {
    return { error: 'Display name must be between 2 and 100 characters.' };
  }
  return { data: name };
}

export function validateAvatarFile(file) {
  if (!file || typeof file.size !== 'number') {
    return { error: 'Select a valid image file.' };
  }
  const type = String(file.type || '').toLowerCase();
  if (!ALLOWED_AVATAR_MIME_TYPES.includes(type)) {
    return { error: 'Profile picture must be a PNG, JPG, WebP, or GIF image.' };
  }
  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return { error: 'Profile picture must be 2 MB or smaller.' };
  }
  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  return { data: { type, ext: extMap[type] || 'png' } };
}
