'use client';

import {useMemo, useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  Inbox,
  LifeBuoy,
  Loader2,
  Mail,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Shield,
} from 'lucide-react';
import {
  createSupportTicket,
  replySupportTicket,
  updateSupportTicketStatus,
} from '@/app/actions';
import {
  SUPPORT_CATEGORIES,
  supportCategoryLabel,
  supportStatusLabel,
  type SupportStatus,
} from '@/lib/support.mjs';
import TeamAvatar from './team-avatar';

export type SupportMessageItem = {
  id: string;
  senderRole: 'participant' | 'admin';
  senderName: string;
  senderAvatar?: string | null;
  body: string;
  createdAt: string;
  createdLabel: string;
};

export type SupportTicketItem = {
  id: string;
  subject: string;
  category: string;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  updatedLabel: string;
  participantName: string;
  participantEmail: string;
  teamName: string | null;
  teamCode: string | null;
  teamAvatar: string | null;
  messages: SupportMessageItem[];
};

function TicketThread({
  ticket,
  viewerRole,
}: {
  ticket: SupportTicketItem;
  viewerRole: 'participant' | 'admin';
}) {
  const router = useRouter();
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isSending, startSending] = useTransition();
  const [isUpdatingStatus, startUpdatingStatus] = useTransition();

  const handleReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setReplyError(null);
    const trimmed = replyText.trim();
    if (!trimmed) {
      setReplyError('Write a message before sending.');
      return;
    }
    startSending(async () => {
      const res = await replySupportTicket({ticketId: ticket.id, message: trimmed});
      if (!res.ok) {
        setReplyError(res.error);
        return;
      }
      setReplyText('');
      router.refresh();
    });
  };

  const handleStatusChange = (nextStatus: SupportStatus) => {
    setStatusError(null);
    startUpdatingStatus(async () => {
      const res = await updateSupportTicketStatus(ticket.id, nextStatus);
      if (!res.ok) {
        setStatusError(res.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="support-thread-pane stack">
      <header className="support-thread-header">
        <div className="stack" style={{gap: 6}}>
          <div className="support-thread-title-row">
            <h2>{ticket.subject}</h2>
            <span className={`support-status-chip is-${ticket.status}`}>
              {supportStatusLabel(ticket.status)}
            </span>
          </div>
          <div className="support-thread-meta">
            <span>{supportCategoryLabel(ticket.category)}</span>
            <span>·</span>
            <span>Updated {ticket.updatedLabel}</span>
          </div>
          {viewerRole === 'admin' && (
            <div className="support-participant-bar">
              {ticket.teamName && (
                <TeamAvatar avatarId={ticket.teamAvatar} teamName={ticket.teamName} size="xs" />
              )}
              <strong>{ticket.participantName}</strong>
              <span className="muted">{ticket.participantEmail}</span>
              {ticket.teamName && (
                <span className="muted">
                  · {ticket.teamName}
                  {ticket.teamCode ? ` (${ticket.teamCode})` : ''}
                </span>
              )}
            </div>
          )}
        </div>

        {viewerRole === 'admin' && (
          <div className="support-thread-actions">
            {ticket.status !== 'resolved' ? (
              <button
                type="button"
                className="btn secondary"
                onClick={() => handleStatusChange('resolved')}
                disabled={isUpdatingStatus}
              >
                {isUpdatingStatus ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={15} aria-hidden="true" />
                )}
                Mark resolved
              </button>
            ) : (
              <button
                type="button"
                className="btn secondary"
                onClick={() => handleStatusChange('open')}
                disabled={isUpdatingStatus}
              >
                {isUpdatingStatus ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <RotateCcw size={15} aria-hidden="true" />
                )}
                Reopen
              </button>
            )}
          </div>
        )}
      </header>

      {statusError && (
        <p className="error" role="alert">
          {statusError}
        </p>
      )}

      <div className="support-messages" role="log" aria-label="Support conversation">
        {ticket.messages.map((msg) => {
          const isMine = msg.senderRole === viewerRole;
          const isAdminMsg = msg.senderRole === 'admin';
          return (
            <article
              key={msg.id}
              className={`support-bubble ${isMine ? 'is-mine' : 'is-other'} ${isAdminMsg ? 'is-admin' : ''}`}
            >
              <div className="support-bubble-head">
                <span className="support-bubble-sender">
                  {isAdminMsg && (
                    msg.senderAvatar ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={msg.senderAvatar} alt="" className="support-sender-avatar" />
                    ) : (
                      <Shield size={13} aria-hidden="true" />
                    )
                  )}
                  <strong>{isAdminMsg ? `${msg.senderName} (Admin)` : msg.senderName}</strong>
                </span>
                <time className="support-bubble-time" dateTime={msg.createdAt}>
                  {msg.createdLabel}
                </time>
              </div>
              <p className="support-bubble-body">{msg.body}</p>
            </article>
          );
        })}
      </div>

      <form className="support-reply-form stack" onSubmit={handleReply}>
        {replyError && (
          <p className="error" role="alert">
            {replyError}
          </p>
        )}
        <label className="field">
          <span>
            {viewerRole === 'admin'
              ? 'Reply to participant'
              : ticket.status === 'resolved'
                ? 'Send a follow-up (reopens this request)'
                : 'Add a follow-up message'}
          </span>
          <textarea
            rows={3}
            value={replyText}
            onChange={(event) => {
              setReplyText(event.target.value);
              if (replyError) setReplyError(null);
            }}
            placeholder={
              viewerRole === 'admin'
                ? 'Write a clear reply for the participant…'
                : 'Share any additional details or follow-up questions…'
            }
            maxLength={2000}
            disabled={isSending}
          />
        </label>
        <div className="support-reply-actions">
          <button type="submit" className="btn" disabled={isSending || !replyText.trim()}>
            {isSending ? (
              <>
                <Loader2 size={15} className="spin" aria-hidden="true" />
                Sending…
              </>
            ) : (
              <>
                <Send size={15} aria-hidden="true" />
                Send reply
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ParticipantSupportCenter({
  tickets,
  contactEmail,
}: {
  tickets: SupportTicketItem[];
  contactEmail?: string | null;
}) {
  const router = useRouter();
  const [category, setCategory] = useState('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [isSubmitting, startSubmitting] = useTransition();
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(tickets[0]?.id ?? null);

  const activeTicket = useMemo(() => {
    if (!tickets.length) return null;
    return tickets.find((t) => t.id === selectedTicketId) ?? tickets[0];
  }, [tickets, selectedTicketId]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    startSubmitting(async () => {
      const res = await createSupportTicket({subject, category, message});
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      setSubject('');
      setMessage('');
      setCategory('general');
      setSelectedTicketId(res.ticketId);
      setFormNotice('Your message has been sent to the admin team.');
      router.refresh();
    });
  };

  return (
    <div className="support-participant-grid">
      <section className="card support-compose-card stack">
        <div className="support-card-head">
          <span className="support-card-icon" aria-hidden="true">
            <LifeBuoy size={19} />
          </span>
          <div>
            <h2>Contact admin</h2>
            <p className="muted">Need help with registration, rounds, submissions, or judging? Send a message directly to the admin.</p>
          </div>
        </div>

        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}
        {formNotice && (
          <p className="notice" role="status">
            {formNotice}
          </p>
        )}

        <form className="stack" onSubmit={handleSubmit}>
          <label className="field">
            <span>Topic</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              disabled={isSubmitting}
            >
              {SUPPORT_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Subject</span>
            <input
              type="text"
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Briefly describe your question or issue"
              minLength={3}
              maxLength={160}
              required
              disabled={isSubmitting}
            />
          </label>

          <label className="field">
            <span>Message</span>
            <textarea
              rows={5}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Include your team details, round name, or any error you encountered…"
              minLength={3}
              maxLength={2000}
              required
              disabled={isSubmitting}
            />
          </label>

          <button type="submit" className="btn" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 size={15} className="spin" aria-hidden="true" />
                Sending request…
              </>
            ) : (
              <>
                <Send size={15} aria-hidden="true" />
                Send support request
              </>
            )}
          </button>
        </form>

        {contactEmail && (
          <div className="support-direct-email">
            <Mail size={15} aria-hidden="true" />
            <span>
              Event helpdesk email:{' '}
              <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
            </span>
          </div>
        )}
      </section>

      <section className="card support-history-card stack">
        <div className="support-card-head">
          <span className="support-card-icon" aria-hidden="true">
            <MessageSquare size={19} />
          </span>
          <div>
            <h2>My support requests ({tickets.length})</h2>
            <p className="muted">Track status updates and read replies from the admin.</p>
          </div>
        </div>

        {tickets.length === 0 ? (
          <div className="support-empty-box">
            <Inbox size={26} aria-hidden="true" />
            <p>You have not sent any support requests yet.</p>
          </div>
        ) : (
          <div className="support-participant-threads">
            {tickets.length > 1 && (
              <div className="support-ticket-pills" role="tablist" aria-label="Your support requests">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTicket?.id === t.id}
                    className={`support-ticket-pill ${activeTicket?.id === t.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedTicketId(t.id)}
                  >
                    <span className="support-ticket-pill-title">{t.subject}</span>
                    <span className={`support-status-chip is-${t.status}`}>
                      {supportStatusLabel(t.status)}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {activeTicket && (
              <TicketThread key={activeTicket.id} ticket={activeTicket} viewerRole="participant" />
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminSupportInbox({tickets}: {tickets: SupportTicketItem[]}) {
  const [statusFilter, setStatusFilter] = useState<'all' | SupportStatus>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(tickets[0]?.id ?? null);

  const counts = useMemo(() => {
    let open = 0;
    let replied = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === 'open') open += 1;
      else if (t.status === 'replied') replied += 1;
      else if (t.status === 'resolved') resolved += 1;
    }
    return {total: tickets.length, open, replied, resolved};
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        t.subject,
        t.participantName,
        t.participantEmail,
        t.teamName || '',
        t.teamCode || '',
        supportCategoryLabel(t.category),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tickets, statusFilter, query]);

  const activeTicket = useMemo(() => {
    if (!filtered.length) return null;
    return filtered.find((t) => t.id === selectedId) ?? filtered[0];
  }, [filtered, selectedId]);

  return (
    <div className="stack">
      <div className="metrics">
        <div className="metric">
          <div className="metric-copy">
            <strong>{counts.open}</strong>
            <span>Awaiting reply</span>
          </div>
        </div>
        <div className="metric">
          <div className="metric-copy">
            <strong>{counts.replied}</strong>
            <span>Replied</span>
          </div>
        </div>
        <div className="metric">
          <div className="metric-copy">
            <strong>{counts.resolved}</strong>
            <span>Resolved</span>
          </div>
        </div>
        <div className="metric">
          <div className="metric-copy">
            <strong>{counts.total}</strong>
            <span>Total requests</span>
          </div>
        </div>
      </div>

      <section className="card support-inbox-card">
        <div className="support-inbox-toolbar">
          <div className="support-filter-tabs" role="tablist" aria-label="Filter support requests by status">
            {(
              [
                ['all', `All (${counts.total})`],
                ['open', `Open (${counts.open})`],
                ['replied', `Replied (${counts.replied})`],
                ['resolved', `Resolved (${counts.resolved})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={statusFilter === key}
                className={`support-filter-tab ${statusFilter === key ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="support-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search participant, team, or subject…"
              aria-label="Search support requests"
            />
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="support-empty-box">
            <Inbox size={28} aria-hidden="true" />
            <p>
              {tickets.length === 0
                ? 'No participant support requests yet.'
                : 'No support requests match the current filter.'}
            </p>
          </div>
        ) : (
          <div className="support-inbox-split">
            <div className="support-inbox-list" role="listbox" aria-label="Support requests">
              {filtered.map((t) => {
                const isSelected = activeTicket?.id === t.id;
                const lastMsg = t.messages[t.messages.length - 1];
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`support-list-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <div className="support-list-item-top">
                      <strong className="support-list-subject">{t.subject}</strong>
                      <span className={`support-status-chip is-${t.status}`}>
                        {supportStatusLabel(t.status)}
                      </span>
                    </div>
                    <div className="support-list-sender">
                      {t.teamName && (
                        <TeamAvatar avatarId={t.teamAvatar} teamName={t.teamName} size="xs" />
                      )}
                      <span>
                        {t.participantName}
                        {t.teamName ? ` · ${t.teamName}` : ''}
                      </span>
                    </div>
                    {lastMsg && <p className="support-list-preview">{lastMsg.body}</p>}
                    <div className="support-list-footer">
                      <span>{supportCategoryLabel(t.category)}</span>
                      <span className="support-list-time">
                        <Clock size={12} aria-hidden="true" />
                        {t.updatedLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="support-inbox-detail">
              {activeTicket && (
                <TicketThread key={activeTicket.id} ticket={activeTicket} viewerRole="admin" />
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
