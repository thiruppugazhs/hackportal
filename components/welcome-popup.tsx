'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  FileText,
  FolderArchive,
  Gavel,
  QrCode,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {markWelcomeSeen} from '@/app/actions';

const ROLE_HIGHLIGHTS: Record<
  string,
  {subtitle: string; steps: {icon: typeof Users; title: string; detail: string}[]}
> = {
  participant: {
    subtitle: 'Your hackathon workspace is ready. Here is how to get started:',
    steps: [
      {
        icon: Users,
        title: 'Complete your registration & pick a team avatar',
        detail: 'Create your individual or team profile and get your event QR ticket.',
      },
      {
        icon: FileText,
        title: 'Choose your problem statement',
        detail: 'Check in at the event venue, pick a challenge, and submit each round on time.',
      },
      {
        icon: Trophy,
        title: 'Track the live leaderboard & reach out anytime',
        detail: 'Follow announcements, podium reveals, and use the Support module if you need help.',
      },
    ],
  },
  judge: {
    subtitle: 'Thank you for judging! Here is a quick overview of your workspace:',
    steps: [
      {
        icon: ClipboardCheck,
        title: 'Review your assigned rounds & teams',
        detail: 'Open Assigned Rounds to see deadlines, max marks, and judge limits.',
      },
      {
        icon: FileText,
        title: 'Inspect submitted projects',
        detail: 'View team descriptions, external links, and uploaded presentation files.',
      },
      {
        icon: Gavel,
        title: 'Submit marks & feedback',
        detail: 'Enter scores and remarks in Evaluations to update live round scoring.',
      },
    ],
  },
  attendance: {
    subtitle: 'Welcome to the reception desk workspace:',
    steps: [
      {
        icon: Users,
        title: 'Browse approved teams',
        detail: 'Look up team names, registration IDs, and member lists anytime.',
      },
      {
        icon: QrCode,
        title: 'Scan event ticket QR codes',
        detail: 'Use the Attendance scanner to verify tickets and check teams in.',
      },
      {
        icon: ClipboardCheck,
        title: 'Track checked-in teams live',
        detail: 'Checked-in teams are immediately unlocked to participate in the event.',
      },
    ],
  },
  admin: {
    subtitle: 'Welcome to your hackathon control center:',
    steps: [
      {
        icon: FolderArchive,
        title: 'Create & manage events in Settings and Event Library',
        detail: 'Launch new events, archive completed editions, or restore them anytime.',
      },
      {
        icon: Users,
        title: 'Manage teams, rounds, judges & attendance',
        detail: 'Control registration windows, problem statements, evaluations, and check-ins.',
      },
      {
        icon: Trophy,
        title: 'Publish live leaderboards & visual reports',
        detail: 'Reveal podium positions, analyze feedbacks, and export PDF/CSV reports.',
      },
    ],
  },
};

export default function WelcomePopup({
  userId,
  name,
  role,
  event,
  showWelcome,
  blocked = false,
}: {
  userId: string;
  name: string;
  role: string;
  event: string;
  showWelcome: boolean;
  blocked?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!showWelcome || blocked) {
      setOpen(false);
      return;
    }
    const storageKey = `hackportal:welcome-seen:${userId}`;
    try {
      if (localStorage.getItem(storageKey) === '1') {
        setOpen(false);
        return;
      }
    } catch {}
    setOpen(true);
  }, [showWelcome, blocked, userId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const dismiss = () => {
    const storageKey = `hackportal:welcome-seen:${userId}`;
    try {
      localStorage.setItem(storageKey, '1');
    } catch {}
    setOpen(false);
    void markWelcomeSeen().catch(() => {});
  };

  if (!open) return null;

  const content = ROLE_HIGHLIGHTS[role] ?? ROLE_HIGHLIGHTS.participant;
  const firstName = name.trim().split(/\s+/)[0] || name || 'there';

  return (
    <dialog
      ref={dialogRef}
      className="welcome-popup"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="welcome-popup-content">
        <header className="welcome-popup-header">
          <span className="welcome-popup-badge" aria-hidden="true">
            <Sparkles size={20} />
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label="Close welcome note"
            onClick={dismiss}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <div className="welcome-popup-intro">
          <span className="welcome-popup-eyebrow">Welcome aboard</span>
          <h2 id={titleId}>
            Welcome to {event}, {firstName}!
          </h2>
          <p>{content.subtitle}</p>
        </div>

        <ul className="welcome-popup-steps">
          {content.steps.map(({icon: Icon, title, detail}) => (
            <li key={title} className="welcome-popup-step">
              <span className="welcome-popup-step-icon" aria-hidden="true">
                <Icon size={17} />
              </span>
              <div>
                <strong>{title}</strong>
                <p>{detail}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="welcome-popup-footer">
          <button type="button" className="btn welcome-popup-cta" onClick={dismiss}>
            Get started
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
