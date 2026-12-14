'use client';

import {useEffect, useId, useRef, useState, useTransition} from 'react';
import {ExternalLink, QrCode, X} from 'lucide-react';
import {useRouter} from 'next/navigation';
import {confirmGroupInvite} from '@/app/group-invite-actions';
import type {RegistrationGroupInvite} from '@/lib/group-invite';
import GroupInviteQr from './group-invite-qr';

export default function GroupInviteGate({invite}: {invite: RegistrationGroupInvite}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(true);
  const [canClose, setCanClose] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    const timer = setTimeout(() => setCanClose(true), 5000);
    return () => {
      clearTimeout(timer);
      dialog.close();
    };
  }, [open]);

  const confirm = () => {
    setError('');
    startTransition(async () => {
      try {
        const result = await confirmGroupInvite(invite.revision);
        if (result.error) setError(result.error);
        router.refresh();
      } catch {
        setError('Could not save your confirmation. Try again.');
      }
    });
  };

  const actions = <div className="group-invite-actions">
    <a className="btn secondary" href={invite.invite_url} target="_blank" rel="noopener noreferrer">
      <ExternalLink size={16} aria-hidden="true"/> Open group invite
    </a>
    <button type="button" className="btn" onClick={confirm} disabled={pending}>
      {pending ? 'Saving…' : 'I’ve joined'}
    </button>
  </div>;

  return <>
    <section className="card stack" inert={open}>
      <h2>Join the event group</h2>
      <p>Your registration is confirmed. Join the group and confirm to continue to the participant portal.</p>
      <div><button type="button" className="btn secondary" onClick={() => {
        setCanClose(false);
        setOpen(true);
      }}><QrCode size={16} aria-hidden="true"/> Show QR code</button></div>
      {!open && actions}
      {!open && error && <p className="field-error" role="alert">{error}</p>}
    </section>
    <dialog ref={dialogRef} className="welcome-popup" aria-labelledby={titleId} onCancel={event => {
      event.preventDefault();
      if (canClose) setOpen(false);
    }}>
      <div className="welcome-popup-content">
        <header className="welcome-popup-header">
          <span className="welcome-popup-badge" aria-hidden="true"><QrCode size={21}/></span>
          {canClose && <button type="button" className="icon-button" aria-label="Close group invite QR code"
            onClick={() => setOpen(false)}><X size={20}/></button>}
        </header>
        <div className="welcome-popup-intro">
          <h2 id={titleId}>Join the event group</h2>
          <p>Your registration is confirmed. Scan the QR code or open the invite on this device. Confirm after you’ve joined to continue.</p>
        </div>
        {open && <figure className="group-invite-qr"><GroupInviteQr url={invite.invite_url}/></figure>}
        {open && actions}
        {open && error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </dialog>
  </>;
}
