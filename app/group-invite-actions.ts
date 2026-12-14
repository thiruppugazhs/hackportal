'use server';

import {revalidatePath} from 'next/cache';
import {authorize} from '@/lib/supabase';
import {normalizeGroupInviteLink} from '@/lib/group-invite';

export async function saveGroupInviteLink(value: string) {
  const {client} = await authorize('admin');
  const url = typeof value === 'string' ? normalizeGroupInviteLink(value) : null;
  if (!url) return {error: 'Enter a valid HTTPS group invite link (up to 1,500 characters).'};
  const {error} = await client.rpc('save_registration_group_invite', {p_url: url, p_enabled: null});
  if (error) return {error: 'Could not save the group invite link. Try again.'};
  revalidatePath('/admin/settings');
  return {error: null, url};
}

export async function setGroupInviteRequired(enabled: boolean) {
  const {client} = await authorize('admin');
  if (typeof enabled !== 'boolean') return {error: 'Invalid group invite setting.'};
  const {error} = await client.rpc('save_registration_group_invite', {p_url: null, p_enabled: enabled});
  if (error) return {error: 'Could not update the group invite requirement. Save a link and try again.'};
  revalidatePath('/admin/settings');
  return {error: null};
}

export async function confirmGroupInvite(revision: string) {
  const {client} = await authorize('participant');
  const {data, error} = await client.rpc('confirm_registration_group_invite', {p_revision: revision});
  if (error) return {error: 'Could not save your confirmation. Try again.'};
  if (!data) return {error: 'The group invite changed. Open the current invite and try again.'};
  return {error: null};
}
