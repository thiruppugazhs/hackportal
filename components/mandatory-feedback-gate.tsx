'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {createBrowserClient} from '@supabase/ssr';
import {Star} from 'lucide-react';
import {getPendingTeamFeedbacks,submitRoundFeedback,type PendingRoundFeedback} from '@/app/actions';
import {DIFFICULTY_OPTIONS,type DifficultyLevel} from '@/lib/feedback.mjs';

const QUALITY_OPTIONS = [
  {value: 5, label: 'Excellent'},
  {value: 4, label: 'Good'},
  {value: 3, label: 'Average'},
  {value: 2, label: 'Poor'},
  {value: 1, label: 'Very Poor'},
];

function RatingChoices<T extends string | number>({
  name, question, options, value, disabled, onChange,
}: {
  name: string;
  question: string;
  options: {value: T; label: string}[];
  value: T | '';
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="feedback-question" disabled={disabled}>
      <legend>{question}</legend>
      <div className="feedback-choices">
        {options.map(option => (
          <label className="feedback-choice" key={option.value}>
            <input type="radio" name={name} value={option.value} checked={value === option.value}
              onChange={() => onChange(option.value)} required/>
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function OverallRating({value, disabled, onChange}: {
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  return (
    <fieldset className="feedback-question" disabled={disabled}>
      <legend>Rate your overall experience</legend>
      <div className="feedback-overall">
        <div className="feedback-stars" onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map(star => (
            <label key={star} className={'feedback-star' + (star <= (hovered || value) ? ' is-lit' : '')}
              onMouseEnter={() => setHovered(star)}>
              <input type="radio" name="overall" value={star} checked={value === star}
                aria-label={star === 1 ? '1 star' : `${star} stars`}
                onChange={() => onChange(star)} required/>
              <Star size={24} strokeWidth={1.7} aria-hidden="true"/>
            </label>
          ))}
        </div>
        <span className="feedback-rating-caption" aria-live="polite">{value ? `${value} / 5` : 'Select a rating'}</span>
      </div>
    </fieldset>
  );
}

export default function MandatoryFeedbackGate({
  role,
  initialPending,
}: {
  role: string;
  initialPending: PendingRoundFeedback[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<PendingRoundFeedback[]>(initialPending);
  const [problemRating, setProblemRating] = useState(0);
  const [difficultyLevel, setDifficultyLevel] = useState<DifficultyLevel | ''>('');
  const [judgeRating, setJudgeRating] = useState(0);
  const [hackathonRating, setHackathonRating] = useState(0);
  const [platformRating, setPlatformRating] = useState(0);
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const checkingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const current = pending[0] ?? null;

  useEffect(() => {
    setPending(initialPending);
  }, [initialPending]);

  // Reset form fields whenever advancing to a different pending round.
  useEffect(() => {
    setProblemRating(0);
    setDifficultyLevel('');
    setJudgeRating(0);
    setHackathonRating(0);
    setPlatformRating(0);
    setComments('');
    setError('');
  }, [current?.roundId]);

  const checkPending = useCallback(async () => {
    if (role !== 'participant' || checkingRef.current) return;
    checkingRef.current = true;
    try {
      const next = await getPendingTeamFeedbacks();
      setPending((prev) => {
        const prevKey = prev.map((x) => x.roundId).join(',');
        const nextKey = next.map((x) => x.roundId).join(',');
        return prevKey === nextKey ? prev : next;
      });
    } catch {
      /* Retry on next realtime event or visibility change. */
    } finally {
      checkingRef.current = false;
    }
  }, [role]);

  // Listen for judge evaluation submissions in real time so the compulsory form opens automatically.
  useEffect(() => {
    if (role !== 'participant') return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;

    const client = createBrowserClient(url, key);
    let disposed = false;
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;

    const triggerCheck = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!disposed) void checkPending();
      }, 100);
    };

    const channel = client
      .channel('participant-feedback-gate')
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'workspace_updates'},
        (payload) => {
          const topic = String((payload.new as {topic?: string} | null)?.topic || '');
          if (topic === 'evaluations' || topic === 'round_feedbacks') {
            triggerCheck();
          }
        },
      )
      .subscribe();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void checkPending();
    }, 20000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkPending();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      disposed = true;
      clearTimeout(debounceTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      void client.removeChannel(channel);
    };
  }, [role, checkPending]);

  const hasPending = Boolean(current);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (role !== 'participant' || !hasPending || !dialog) return;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [hasPending, role]);

  if (role !== 'participant' || !current) return null;

  const isComplete =
    problemRating >= 1 &&
    Boolean(difficultyLevel) &&
    judgeRating >= 1 &&
    hackathonRating >= 1 &&
    platformRating >= 1;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!current || submitting) return;
    if (!isComplete || !difficultyLevel) {
      setError('Please complete all required ratings and select the difficulty level before submitting.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await submitRoundFeedback({
        roundId: current.roundId,
        problem_rating: problemRating,
        difficulty_level: difficultyLevel,
        judge_rating: judgeRating,
        hackathon_rating: hackathonRating,
        platform_rating: platformRating,
        comments,
      });
      if (!result.ok) {
        setError(result.error);
      } else {
        setPending(result.pending);
        router.refresh();
      }
    } catch {
      setError('Unable to submit feedback. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="feedback-gate-card"
      aria-labelledby="mandatory-feedback-title"
      aria-describedby="mandatory-feedback-subtitle"
      onCancel={event => event.preventDefault()}
    >
      <header className="feedback-gate-header">
        <span className="feedback-gate-eyebrow">{current.roundName}</span>
        <h2 id="mandatory-feedback-title">Share your {current.roundName} feedback</h2>
        <p id="mandatory-feedback-subtitle">How was your experience? Complete this form to continue.</p>
      </header>

      <form className="feedback-gate-form" onSubmit={handleSubmit} noValidate>
        <div className="feedback-gate-fields" key={current.roundId}>
          <RatingChoices name="problem" question="How was the problem statement?"
            options={QUALITY_OPTIONS} value={problemRating} disabled={submitting}
            onChange={value => { setProblemRating(value); setError(''); }}/>

          <RatingChoices name="difficulty" question="How difficult was this round?"
            options={DIFFICULTY_OPTIONS.map(({key, label}) => ({
              value: key,
              label: key === 'hard' ? 'Difficult' : key === 'very_hard' ? 'Very Difficult' : label,
            }))} value={difficultyLevel} disabled={submitting}
            onChange={value => { setDifficultyLevel(value); setError(''); }}/>

          <RatingChoices name="platform" question="How was the website performance during this round?"
            options={QUALITY_OPTIONS} value={platformRating} disabled={submitting}
            onChange={value => { setPlatformRating(value); setError(''); }}/>

          <RatingChoices name="judge" question="How was the judging experience?"
            options={QUALITY_OPTIONS} value={judgeRating} disabled={submitting}
            onChange={value => { setJudgeRating(value); setError(''); }}/>

          <OverallRating value={hackathonRating} disabled={submitting}
            onChange={value => { setHackathonRating(value); setError(''); }}/>

          <details className="feedback-comments">
            <summary>Add comments (optional)</summary>
            <label className="feedback-comments-field">
              <span className="sr-only">Additional comments</span>
              <textarea rows={3} maxLength={1000} disabled={submitting} value={comments}
                onChange={event => setComments(event.target.value)}
                placeholder="Share any suggestions or issues from this round."/>
            </label>
          </details>
          {error && <p className="error" role="alert">{error}</p>}
        </div>

        <footer className="feedback-gate-footer">
          <button type="submit" className="btn feedback-submit-btn" disabled={submitting || !isComplete}
            aria-busy={submitting}>
            {submitting ? 'Submitting…' : pending.length > 1 ? 'Submit and continue' : 'Submit feedback'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
