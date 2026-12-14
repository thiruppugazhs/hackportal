'use client';

import {useId, useState, useTransition} from 'react';
import {saveGroupInviteLink, setGroupInviteRequired} from '@/app/group-invite-actions';
import {normalizeGroupInviteLink, type RegistrationGroupInvite} from '@/lib/group-invite';
import GroupInviteQr from './group-invite-qr';

export default function GroupInviteSettings({invite}: {invite: RegistrationGroupInvite | null}) {
  const id = useId();
  const [link, setLink] = useState(invite?.invite_url ?? '');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const preview = normalizeGroupInviteLink(link);
  const saved = preview === invite?.invite_url;

  return <section className="card stack">
    <h2>Participant group invite</h2>
    <p>Paste a WhatsApp or other group invite link to preview its QR code. Enable the requirement to prompt registered participants to join.</p>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      setError('');
      setStatus('');
      startTransition(async () => {
        try {
          const result = await saveGroupInviteLink(link);
          if (result.error !== null) setError(result.error);
          else {
            setLink(result.url);
            setStatus('Group invite saved.');
          }
        } catch {
          setError('Could not save the group invite link. Try again.');
        }
      });
    }}>
      <label className="field" htmlFor={id}>
        <span>Group invite link</span>
        <input id={id} type="url" maxLength={1500} placeholder="https://…" required value={link}
          disabled={pending} onChange={event => {
            setLink(event.currentTarget.value);
            setError('');
            setStatus('');
          }}/>
      </label>
      {preview && <figure className="group-invite-qr"><GroupInviteQr url={preview}/><figcaption>QR code preview</figcaption></figure>}
      <div><button type="submit" className="btn" disabled={pending || !preview || saved}>Save invite link</button></div>
    </form>
    <div className="instant-toggle">
      <label className="toggle-field">
        <span>Require participants to join</span>
        <input type="checkbox" role="switch" checked={invite?.enabled ?? false}
          disabled={pending || !invite} onChange={event => {
            const enabled = event.currentTarget.checked;
            setError('');
            setStatus('');
            startTransition(async () => {
              try {
                const result = await setGroupInviteRequired(enabled);
                if (result.error) setError(result.error);
                else setStatus(enabled ? 'Group invite required.' : 'Group invite requirement disabled.');
              } catch {
                setError('Could not update the group invite requirement. Try again.');
              }
            });
          }}/>
      </label>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}
