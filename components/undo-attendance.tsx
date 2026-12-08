'use client';

import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {removeTeamAttendance} from '@/app/actions';

export default function UndoAttendance({teamId}: {teamId: string}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState('');

  return (
    <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}
      <div>
        <button
          type="button"
          className="btn danger"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            setError('');
            start(async () => {
              const res = await removeTeamAttendance(teamId);
              if (!res.ok) setError(res.error);
              else router.refresh();
            });
          }}
        >
          {busy ? 'Removing…' : 'Remove attendance'}
        </button>
      </div>
    </div>
  );
}
