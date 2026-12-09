export type SupportCategoryId =
  | 'general'
  | 'registration'
  | 'problem'
  | 'submission'
  | 'judging'
  | 'technical';

export type SupportStatus = 'open' | 'replied' | 'resolved';

export const SUPPORT_CATEGORIES: { id: SupportCategoryId; label: string }[];
export const SUPPORT_STATUSES: SupportStatus[];
export const ALLOWED_AVATAR_MIME_TYPES: string[];
export const MAX_AVATAR_BYTES: number;

export function supportCategoryLabel(category?: string | null): string;
export function supportStatusLabel(status?: string | null): string;
export function isValidSupportStatus(status?: string | null): status is SupportStatus;

export function validateNewSupportTicket(input: {
  subject?: string;
  category?: string;
  message?: string;
}):
  | { error: string; data?: undefined }
  | { error?: undefined; data: { subject: string; category: SupportCategoryId; message: string } };

export function validateSupportReply(input: {
  ticketId?: string;
  message?: string;
}):
  | { error: string; data?: undefined }
  | { error?: undefined; data: { ticketId: string; message: string } };

export function validateAdminName(
  raw?: string | null,
): { error: string; data?: undefined } | { error?: undefined; data: string };

export function validateAvatarFile(file: {
  type?: string | null;
  size?: number | null;
}):
  | { error: string; data?: undefined }
  | { error?: undefined; data: { type: string; ext: string } };
