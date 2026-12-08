'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {createBrowserClient} from '@supabase/ssr';
import {ClipboardCheck,Star} from 'lucide-react';
import {getPendingTeamFeedbacks,submitRoundFeedback,type PendingRoundFeedback} from '@/app/actions';
import {DIFFICULTY_OPTIONS,RATING_LABELS,type DifficultyLevel} from '@/lib/feedback.mjs';

type StarRatingProps = {
  id: string;
  label: string;
  hint: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
};

function StarRatingField({id, label, hint, value, disabled, onChange}: StarRatingProps) {
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;

  return (
    <div className="feedback-question">
      <div className="feedback-question-head">
        <div>
          <label className="feedback-question-label" htmlFor={`${id}-1`}>
            {label} <span className="feedback-required" aria-hidden="true">*</span>
          </label>
          <p className="feedback-question-hint">{hint}</p>
        </div>
        <span className="feedback-rating-caption" aria-live="polite">
          {shown ? `${shown} / 5 · ${RATING_LABELS[shown]}` : 'Select rating'}
        </span>
      </div>

      <div
        className="feedback-stars"
        role="radiogroup"
        aria-label={label}
        onMouseLeave={() => setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= shown;
          const selected = star === value;
          return (
            <button
              key={star}
              id={`${id}-${star}`}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${star} out of 5 stars — ${RATING_LABELS[star]}`}
              className={'feedback-star-btn' + (active ? ' is-lit' : '') + (selected ? ' is-selected' : '')}
              disabled={disabled}
              onMouseEnter={() => setHovered(star)}
              onFocus={() => setHovered(star)}
              onBlur={() => setHovered(0)}
              onClick={() => onChange(star)}
            >
              <Star size={24} strokeWidth={1.9} fill={active ? 'currentColor' : 'none'} aria-hidden="true" />
              <span>{star}</span>
            </button>
          );
        })}
      </div>
    </div>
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

  // Lock page scrolling and prevent Escape from dismissing the compulsory feedback overlay.
  useEffect(() => {
    if (!current) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockEscape, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', blockEscape, true);
    };
  }, [current]);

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
    <div
      className="feedback-gate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-feedback-title"
      aria-describedby="mandatory-feedback-subtitle"
    >
      <div className="feedback-gate-card">
        <header className="feedback-gate-header">
          <span className="feedback-gate-icon" aria-hidden="true">
            <ClipboardCheck size={24} strokeWidth={2} />
          </span>
          <div className="feedback-gate-title-copy">
            <span className="feedback-gate-eyebrow">
              Compulsory Round Feedback{pending.length > 1 ? ` · 1 of ${pending.length} pending` : ''}
            </span>
            <h2 id="mandatory-feedback-title">{current.roundName} Evaluation Completed</h2>
            <p id="mandatory-feedback-subtitle">
              Your team (<strong>{current.teamName}</strong>) has been evaluated for <strong>{current.roundName}</strong>.
              Please complete this quick feedback form to continue using the portal.
            </p>
          </div>
        </header>

        <form className="feedback-gate-form stack" onSubmit={handleSubmit} noValidate>
          <StarRatingField
            id="fb-problem"
            label="1. Problem Statement"
            hint="How clear, relevant, and engaging was the problem statement?"
            value={problemRating}
            disabled={submitting}
            onChange={(val) => {
              setProblemRating(val);
              setError('');
            }}
          />

          <div className="feedback-question">
            <div className="feedback-question-head">
              <div>
                <span className="feedback-question-label">
                  2. Difficulty Level <span className="feedback-required" aria-hidden="true">*</span>
                </span>
                <p className="feedback-question-hint">How challenging was this round for your team?</p>
              </div>
              <span className="feedback-rating-caption">
                {difficultyLevel
                  ? DIFFICULTY_OPTIONS.find((opt) => opt.key === difficultyLevel)?.label
                  : 'Select difficulty'}
              </span>
            </div>
            <div className="feedback-difficulty-grid" role="radiogroup" aria-label="Difficulty level">
              {DIFFICULTY_OPTIONS.map((option) => {
                const selected = difficultyLevel === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={submitting}
                    className={`feedback-difficulty-btn diff-${option.key}${selected ? ' is-selected' : ''}`}
                    onClick={() => {
                      setDifficultyLevel(option.key);
                      setError('');
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <StarRatingField
            id="fb-judge"
            label="3. About the Judge"
            hint="How fair, attentive, and helpful was the judge during evaluation?"
            value={judgeRating}
            disabled={submitting}
            onChange={(val) => {
              setJudgeRating(val);
              setError('');
            }}
          />

          <StarRatingField
            id="fb-hackathon"
            label="4. About the Hackathon"
            hint="How is the overall event organization, schedule, and atmosphere?"
            value={hackathonRating}
            disabled={submitting}
            onChange={(val) => {
              setHackathonRating(val);
              setError('');
            }}
          />

          <StarRatingField
            id="fb-platform"
            label="5. About the Platform"
            hint="How smooth and intuitive was the Hackportal experience?"
            value={platformRating}
            disabled={submitting}
            onChange={(val) => {
              setPlatformRating(val);
              setError('');
            }}
          />

          <label className="feedback-comments-field">
            <span>Additional Comments (Optional)</span>
            <textarea
              rows={3}
              maxLength={1000}
              disabled={submitting}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Share any highlights, suggestions, or issues from this round…"
            />
          </label>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <div className="feedback-gate-footer">
            <p className="muted">
              {isComplete
                ? 'All required ratings completed. Ready to submit.'
                : 'Complete all 5 required sections above to continue.'}
            </p>
            <button
              type="submit"
              className="btn feedback-submit-btn"
              disabled={submitting || !isComplete}
              aria-busy={submitting}
            >
              {submitting
                ? 'Submitting feedback…'
                : pending.length > 1
                  ? 'Submit & continue to next round'
                  : 'Submit feedback'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
