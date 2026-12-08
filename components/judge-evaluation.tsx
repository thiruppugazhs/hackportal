'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {evaluate} from '@/app/actions';

export default function JudgeEvaluation({
  roundId,
  teamId,
  maxMarks,
  marks,
  remarks,
  submitted,
  progressNote,
}: {
  roundId: string;
  teamId: string;
  maxMarks: number;
  marks?: number | string;
  remarks?: string;
  submitted: boolean;
  progressNote?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);

  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        data.set('round_id', roundId);
        data.set('team_id', teamId);
        data.set('mode', (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') || 'submit');
        setBusy(true);
        setNotice('');
        try {
          const r = await evaluate(data);
          setFailed(!r.ok);
          setNotice(r.ok ? r.message : r.error);
          router.refresh();
        } catch {
          setFailed(true);
          setNotice('Unable to save evaluation. Please try again.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Evaluate submission</h2>
      {progressNote && <p className="muted">{progressNote}</p>}
      <label>
        Marks (out of {maxMarks})
        <input
          type="number"
          name="marks"
          min={0}
          max={maxMarks}
          step="0.01"
          defaultValue={marks}
          required
          disabled={busy}
        />
      </label>
      <label>
        Remarks / feedback
        <textarea
          name="remarks"
          defaultValue={remarks}
          placeholder="Optional feedback for the evaluation"
          disabled={busy}
        />
      </label>
      {notice && (
        <p role={failed ? 'alert' : 'status'} className={failed ? 'error' : 'muted'}>
          {notice}
        </p>
      )}
      <div className="row" style={{justifyContent: 'flex-start'}}>
        {!submitted && (
          <button className="btn secondary" type="submit" value="draft" disabled={busy}>
            Save draft
          </button>
        )}
        <button className="btn" type="submit" value="submit" disabled={busy}>
          {busy ? 'Saving…' : submitted ? 'Update evaluation' : 'Submit evaluation'}
        </button>
      </div>
    </form>
  );
}
