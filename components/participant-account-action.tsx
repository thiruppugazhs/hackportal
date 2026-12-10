'use client';

import {useId, useRef, useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {deleteMyParticipantAccount, manageParticipantAccount} from '@/app/actions';

type AccountAction = {operation: 'delete'; participantId?: string} |
  {operation: 'ban' | 'unban'; participantId: string};

const labels = {delete: 'Delete account', ban: 'Ban account', unban: 'Unban account'};
const descriptions = {
  delete: 'This permanently removes sign-in access and clears the account profile. Registration, payment and event records are retained. Deleting the account does not issue a refund.',
  ban: 'This blocks the participant from signing in and using the portal until an administrator lifts the ban.',
  unban: 'This restores the participant’s access to the portal.',
};

export default function ParticipantAccountAction({operation, participantId}: AccountAction) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const labelId = useId();
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const label = labels[operation];
  const impact = participantId && operation === 'delete'
    ? 'This permanently deletes the participant account, its registration and linked event records. Any Razorpay payment must be refunded separately.'
    : descriptions[operation];

  function confirm() {
    setError('');
    startTransition(async () => {
      try {
        const result = participantId
          ? await manageParticipantAccount(participantId, operation)
          : await deleteMyParticipantAccount();
        if (result.error) { setError(result.error); return; }
        dialog.current?.close();
        if (!participantId) router.replace('/login?message=Your+account+was+deleted.');
        router.refresh();
      } catch {
        setError('Could not update the account. Try again.');
      }
    });
  }

  return <>
    <button type="button" className={'records-action' + (operation === 'delete' ? ' delete-trigger' : '')}
      aria-haspopup="dialog" onClick={() => { setError(''); dialog.current?.showModal(); cancel.current?.focus(); }}>
      {label}
    </button>
    <dialog ref={dialog} className="profile-dialog delete-dialog" role="alertdialog"
      aria-labelledby={labelId} aria-describedby={labelId + '-impact'}
      onCancel={event => { if (pending) event.preventDefault(); }}>
      <div className="stack delete-dialog-content">
        <h2 id={labelId}>{label}?</h2>
        <p id={labelId + '-impact'}>{impact}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="delete-dialog-actions">
          <button ref={cancel} type="button" className="btn secondary" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className={operation === 'unban' ? 'btn' : 'btn danger'} disabled={pending} aria-busy={pending} onClick={confirm}>
            {pending ? 'Saving…' : label}
          </button>
        </div>
      </div>
    </dialog>
  </>;
}
