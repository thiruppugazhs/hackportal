'use client';

import {useState, useTransition} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {
  Archive,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FolderArchive,
  FolderOpen,
  Gavel,
  Layers,
  Loader2,
  MapPin,
  MessageSquareText,
  Plus,
  Radio,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {getEventFolderContents, setLibraryEventStatus} from '@/app/actions';
import type {
  EventLibraryFolder,
  EventLibraryFolderDetail,
  EventLibraryStatus,
} from '@/lib/event-library';
import TeamAvatar from './team-avatar';

type FolderTab =
  | 'overview'
  | 'registrations'
  | 'leaderboard'
  | 'attendance'
  | 'participants'
  | 'staff'
  | 'rounds'
  | 'submissions'
  | 'feedbacks'
  | 'announcements';

function formatDate(iso?: string | null, tz = 'Asia/Kolkata'): string {
  if (!iso) return 'Not scheduled';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Not scheduled';
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  });
}

function formatInr(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rem = String(Math.abs(paise % 100)).padStart(2, '0');
  return `₹${rupees.toLocaleString('en-IN')}.${rem}`;
}

export default function AdminEventLibrary({
  folders,
  migrationMissing,
  createdId,
}: {
  folders: EventLibraryFolder[];
  migrationMissing: boolean;
  createdId?: string;
}) {
  const router = useRouter();
  const [confirmAction, setConfirmAction] = useState<{
    id: string;
    targetStatus: EventLibraryStatus;
  } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(
    createdId ? 'Event created and added to the Event Library as Live.' : null,
  );
  const [isMutating, startMutating] = useTransition();

  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [folderDetail, setFolderDetail] = useState<EventLibraryFolderDetail | null>(null);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FolderTab>('overview');

  const liveFolder = folders.find((f) => f.status === 'live') ?? null;

  const handleOpenFolder = async (folderId: string) => {
    if (openFolderId === folderId && folderDetail) {
      setOpenFolderId(null);
      setFolderDetail(null);
      return;
    }
    setOpenFolderId(folderId);
    setFolderDetail(null);
    setFolderError(null);
    setActiveTab('overview');
    setLoadingFolder(true);
    try {
      const res = await getEventFolderContents(folderId);
      if (!res.ok) {
        setFolderError(res.error);
      } else {
        setFolderDetail(res.detail);
      }
    } catch {
      setFolderError('Unable to load event folder details.');
    } finally {
      setLoadingFolder(false);
    }
  };

  const handleStatusConfirm = (folder: EventLibraryFolder, targetStatus: EventLibraryStatus) => {
    setStatusError(null);
    setStatusNotice(null);
    startMutating(async () => {
      const res = await setLibraryEventStatus(folder.id, targetStatus);
      if (!res.ok) {
        setStatusError(res.error);
        return;
      }
      setConfirmAction(null);
      if (targetStatus === 'completed') {
        setStatusNotice(
          `"${folder.name}" is now Completed. All event data (registrations, teams, participants, judges, attendance, leaderboard, submissions, evaluations, feedbacks, support, and settings) is safely preserved inside this folder and removed from active modules.`,
        );
      } else {
        setStatusNotice(
          `"${folder.name}" is now Live. All stored data inside this folder has been restored back to the website.`,
        );
      }
      if (openFolderId === folder.id) {
        const refreshed = await getEventFolderContents(folder.id);
        if (refreshed.ok) setFolderDetail(refreshed.detail);
      }
      router.refresh();
    });
  };

  if (migrationMissing) {
    return (
      <section className="card stack">
        <h2>Event Library database setup required</h2>
        <p className="muted">
          Apply <code>supabase/migrations/021_event_library.sql</code> and <code>023_event_library_safeupdate_fix.sql</code> in your Supabase SQL Editor to enable Event Library folders, archiving, and live restoration.
        </p>
      </section>
    );
  }

  return (
    <div className="event-library stack">
      <section className="card event-library-banner">
        <div className="event-library-banner-copy">
          <div className="event-library-live-indicator">
            <span className={`event-status-dot ${liveFolder ? 'is-live' : 'is-idle'}`} />
            <strong>
              {liveFolder ? `Live event: ${liveFolder.name}` : 'No event is currently live'}
            </strong>
          </div>
          <p className="muted">
            {liveFolder
              ? 'Event folders are permanently preserved. Setting an event to Completed stores all registrations, teams, participants, judges, leaderboard, submissions, evaluations, and logs inside its folder and clears active modules. Switch back to Live anytime to restore everything.'
              : 'Create a new event in Settings or switch any completed event folder below back to Live to restore all of its stored data onto the website.'}
          </p>
        </div>
        <Link className="btn" href="/admin/settings">
          <Plus size={16} aria-hidden="true" />
          Create new event
        </Link>
      </section>

      {statusError && (
        <p className="error" role="alert">
          {statusError}
        </p>
      )}
      {statusNotice && (
        <p className="notice" role="status">
          <CheckCircle2 size={16} aria-hidden="true" style={{verticalAlign: '-3px', marginRight: 6}} />
          {statusNotice}
        </p>
      )}

      {folders.length === 0 ? (
        <section className="card event-library-empty stack">
          <FolderArchive size={34} aria-hidden="true" />
          <h2>No event folders yet</h2>
          <p className="muted">
            Go to Settings, configure your hackathon details, and click <strong>Create event</strong> to create your first event folder here.
          </p>
          <Link className="btn" href="/admin/settings">
            Go to Settings
          </Link>
        </section>
      ) : (
        <div className="event-folder-grid">
          {folders.map((folder) => {
            const isLive = folder.status === 'live';
            const isConfirming = confirmAction?.id === folder.id;
            const isOpened = openFolderId === folder.id;

            return (
              <article
                key={folder.id}
                className={`card event-folder-card ${isLive ? 'is-live' : 'is-completed'} ${isOpened ? 'is-opened' : ''}`}
              >
                <div className="event-folder-head">
                  <div className="event-folder-title-wrap">
                    <span className={`event-folder-icon ${isLive ? 'is-live' : 'is-completed'}`} aria-hidden="true">
                      {isLive ? <FolderOpen size={22} /> : <FolderArchive size={22} />}
                    </span>
                    <div className="event-folder-title-copy">
                      <h3>{folder.name}</h3>
                      {folder.settings.tagline && (
                        <p className="muted event-folder-tagline">{folder.settings.tagline}</p>
                      )}
                    </div>
                  </div>
                  <span className={`event-status-badge ${isLive ? 'is-live' : 'is-completed'}`}>
                    {isLive ? <Radio size={12} aria-hidden="true" /> : <Archive size={12} aria-hidden="true" />}
                    {isLive ? 'Live' : 'Completed'}
                  </span>
                </div>

                <div className="event-folder-meta">
                  {folder.settings.venue && (
                    <span>
                      <MapPin size={13} aria-hidden="true" />
                      {folder.settings.venue}
                    </span>
                  )}
                  <span>
                    <Calendar size={13} aria-hidden="true" />
                    {folder.settings.event_date
                      ? formatDate(folder.settings.event_date, folder.settings.timezone)
                      : 'Date not set'}
                  </span>
                </div>

                <div className="event-folder-stats">
                  <div>
                    <strong>{folder.stats.participants}</strong>
                    <span>Participants</span>
                  </div>
                  <div>
                    <strong>{folder.stats.teams}</strong>
                    <span>Teams</span>
                  </div>
                  <div>
                    <strong>{folder.stats.judges}</strong>
                    <span>Judges</span>
                  </div>
                  <div>
                    <strong>{folder.stats.rounds}</strong>
                    <span>Rounds</span>
                  </div>
                  <div>
                    <strong>{folder.stats.submissions}</strong>
                    <span>Submissions</span>
                  </div>
                  <div>
                    <strong>{formatInr(folder.stats.revenue_paise)}</strong>
                    <span>Revenue</span>
                  </div>
                </div>

                <div className="event-folder-status-bar">
                  <span className="event-status-label">Event status</span>
                  <div className="event-status-switch" role="group" aria-label={`Status for ${folder.name}`}>
                    <button
                      type="button"
                      className={`event-status-opt ${isLive ? 'is-active is-live' : ''}`}
                      disabled={isMutating || isLive}
                      onClick={() => setConfirmAction({id: folder.id, targetStatus: 'live'})}
                    >
                      Live
                    </button>
                    <button
                      type="button"
                      className={`event-status-opt ${!isLive ? 'is-active is-completed' : ''}`}
                      disabled={isMutating || !isLive}
                      onClick={() => setConfirmAction({id: folder.id, targetStatus: 'completed'})}
                    >
                      Completed
                    </button>
                  </div>
                </div>

                {isConfirming && confirmAction && (
                  <div className="event-confirm-box" role="alert">
                    <p>
                      {confirmAction.targetStatus === 'completed'
                        ? 'Mark as Completed? Everything (registrations, teams, participants, judges, attendance, leaderboard, rounds, submissions, evaluations, feedbacks, support, and logs) will be stored permanently inside this folder and removed from active modules. Click Live anytime to restore.'
                        : liveFolder && liveFolder.id !== folder.id
                          ? `Set "${folder.name}" as Live? The currently live event ("${liveFolder.name}") will be archived into its folder first, and all stored data inside "${folder.name}" will be restored to the website.`
                          : `Set "${folder.name}" as Live? All stored registrations, participants, judges, teams, leaderboard, rounds, submissions, evaluations, and settings will be restored to the website.`}
                    </p>
                    <div className="event-confirm-actions">
                      <button
                        type="button"
                        className="btn"
                        disabled={isMutating}
                        onClick={() => handleStatusConfirm(folder, confirmAction.targetStatus)}
                      >
                        {isMutating ? (
                          <>
                            <Loader2 size={14} className="spin" aria-hidden="true" />
                            Processing…
                          </>
                        ) : confirmAction.targetStatus === 'completed' ? (
                          'Confirm Completed'
                        ) : (
                          'Confirm Restore to Live'
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        disabled={isMutating}
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="event-folder-footer">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => void handleOpenFolder(folder.id)}
                  >
                    <FolderOpen size={15} aria-hidden="true" />
                    {isOpened ? 'Close folder' : 'Open folder'}
                  </button>
                  <span className="muted" style={{fontSize: 12}}>
                    {isLive ? 'Active on website' : 'Protected archive'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {openFolderId && (
        <section className="card event-inspector stack" aria-label="Event folder contents">
          <div className="event-inspector-head">
            <div className="event-inspector-title">
              <FolderOpen size={20} aria-hidden="true" />
              <div>
                <span className="muted" style={{fontSize: 12}}>
                  Event Library Folder
                </span>
                <h2>{folderDetail?.folder.name || folders.find((f) => f.id === openFolderId)?.name}</h2>
              </div>
              {folderDetail && (
                <span className={`event-status-badge ${folderDetail.folder.status === 'live' ? 'is-live' : 'is-completed'}`}>
                  {folderDetail.folder.status === 'live' ? 'Live' : 'Completed'}
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                setOpenFolderId(null);
                setFolderDetail(null);
              }}
            >
              <X size={15} aria-hidden="true" />
              Close
            </button>
          </div>

          {loadingFolder && (
            <div className="event-inspector-loading">
              <Loader2 size={18} className="spin" aria-hidden="true" />
              <span>Loading stored event folder contents…</span>
            </div>
          )}

          {folderError && (
            <p className="error" role="alert">
              {folderError}
            </p>
          )}

          {folderDetail && !loadingFolder && (
            <>
              <div className="event-inspector-tabs" role="tablist">
                {(
                  [
                    ['overview', 'Overview', FileText],
                    ['registrations', `Registrations & Teams (${folderDetail.teams.length})`, ClipboardCheck],
                    ['leaderboard', `Leaderboard (${folderDetail.leaderboard.length})`, Trophy],
                    ['attendance', `Attendance (${folderDetail.teams.filter((t) => t.checkedIn).length})`, UserCheck],
                    ['participants', `Participants (${folderDetail.participants.length})`, Users],
                    ['staff', `Judges & Staff (${folderDetail.judges.length + folderDetail.attendanceMarkers.length})`, Gavel],
                    ['rounds', `Problems & Rounds (${folderDetail.problems.length + folderDetail.rounds.length})`, Layers],
                    ['submissions', `Submissions & Evals (${folderDetail.submissions.length + folderDetail.evaluations.length})`, FileText],
                    ['feedbacks', `Feedbacks & Support (${folderDetail.feedbacks.length + folderDetail.supportTickets.length})`, MessageSquareText],
                    ['announcements', `Announcements (${folderDetail.announcements.length})`, Bell],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === key}
                    className={`event-inspector-tab ${activeTab === key ? 'is-active' : ''}`}
                    onClick={() => setActiveTab(key)}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>

              {activeTab === 'overview' && (
                <div className="stack">
                  <dl className="event-detail-grid">
                    <div>
                      <dt>Event name</dt>
                      <dd>{folderDetail.folder.settings.name}</dd>
                    </div>
                    <div>
                      <dt>Venue</dt>
                      <dd>{folderDetail.folder.settings.venue || 'Not specified'}</dd>
                    </div>
                    <div>
                      <dt>Event date</dt>
                      <dd>{formatDate(folderDetail.folder.settings.event_date, folderDetail.folder.settings.timezone)}</dd>
                    </div>
                    <div>
                      <dt>Registration window</dt>
                      <dd>
                        {folderDetail.folder.settings.registration_start
                          ? `${formatDate(folderDetail.folder.settings.registration_start, folderDetail.folder.settings.timezone)} – ${formatDate(folderDetail.folder.settings.registration_end, folderDetail.folder.settings.timezone)}`
                          : 'Open / manual'}
                      </dd>
                    </div>
                    <div>
                      <dt>Team size</dt>
                      <dd>
                        {folderDetail.folder.settings.min_team} to {folderDetail.folder.settings.max_team} members
                      </dd>
                    </div>
                    <div>
                      <dt>Contact email</dt>
                      <dd>{folderDetail.folder.settings.email || '—'}</dd>
                    </div>
                    <div>
                      <dt>Stored records summary</dt>
                      <dd>
                        {folderDetail.teams.length} teams · {folderDetail.submissionsCount} submissions · {folderDetail.evaluationsCount} evaluations · {folderDetail.feedbacksCount} feedbacks · {folderDetail.supportTicketsCount} support tickets
                      </dd>
                    </div>
                    <div>
                      <dt>{folderDetail.folder.archivedAt ? 'Archived at' : 'Created at'}</dt>
                      <dd>
                        {formatDate(
                          folderDetail.folder.archivedAt || folderDetail.folder.createdAt,
                          folderDetail.folder.settings.timezone,
                        )}
                      </dd>
                    </div>
                  </dl>
                  {folderDetail.folder.settings.description && (
                    <div className="event-text-block">
                      <h4>Description</h4>
                      <p>{folderDetail.folder.settings.description}</p>
                    </div>
                  )}
                  {folderDetail.folder.settings.prizes && (
                    <div className="event-text-block">
                      <h4>Prizes</h4>
                      <p>{folderDetail.folder.settings.prizes}</p>
                    </div>
                  )}
                  {folderDetail.folder.settings.rules && (
                    <div className="event-text-block">
                      <h4>Rules</h4>
                      <p>{folderDetail.folder.settings.rules}</p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'registrations' && (
                folderDetail.teams.length === 0 ? (
                  <p className="muted">No registrations or teams stored in this event folder.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Team</th>
                          <th>ID</th>
                          <th>Type</th>
                          <th>Members</th>
                          <th>Problem</th>
                          <th>Status</th>
                          <th>Payment</th>
                          <th>Registered</th>
                        </tr>
                      </thead>
                      <tbody>
                        {folderDetail.teams.map((t) => (
                          <tr key={t.id}>
                            <td>
                              <span className="team-identity-inline">
                                <TeamAvatar avatarId={t.avatar} teamName={t.name} size="xs" />
                                <span>{t.name}</span>
                              </span>
                            </td>
                            <td>{t.code}</td>
                            <td className="team-status">{t.kind}</td>
                            <td>
                              {t.memberCount}
                              {t.members.length > 0 ? ` (${t.members.map((m) => m.name).join(', ')})` : ''}
                            </td>
                            <td>{t.problemTitle || '—'}</td>
                            <td className="team-status">{t.status.replaceAll('_', ' ')}</td>
                            <td>{t.paid ? `Paid (${formatInr(t.paidAmountPaise)})` : 'Unpaid'}</td>
                            <td>{formatDate(t.createdAt, folderDetail.folder.settings.timezone)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {activeTab === 'leaderboard' && (
                folderDetail.leaderboard.length === 0 ? (
                  <p className="muted">No leaderboard standings stored in this event folder yet.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Team</th>
                          <th>ID</th>
                          {folderDetail.leaderboardRounds.map((r) => (
                            <th key={r.id}>{r.name}</th>
                          ))}
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {folderDetail.leaderboard.map((row) => (
                          <tr key={row.id}>
                            <td>
                              <strong>{row.rank ? `#${row.rank}` : '—'}</strong>
                            </td>
                            <td>
                              <span className="team-identity-inline">
                                <TeamAvatar avatarId={row.avatar} teamName={row.name} size="xs" />
                                <span>{row.name}</span>
                              </span>
                            </td>
                            <td>{row.code}</td>
                            {folderDetail.leaderboardRounds.map((r) => {
                              const score = row.roundScores[r.id];
                              return <td key={r.id}>{score !== null && score !== undefined ? score : '—'}</td>;
                            })}
                            <td>
                              <strong>{row.total}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {activeTab === 'attendance' && (
                (() => {
                  const checkedIn = folderDetail.teams.filter((t) => t.checkedIn);
                  if (checkedIn.length === 0) {
                    return <p className="muted">No checked-in teams stored in this event folder.</p>;
                  }
                  return (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Team</th>
                            <th>ID</th>
                            <th>Participants</th>
                            <th>Checked in at</th>
                            <th>Marked by</th>
                          </tr>
                        </thead>
                        <tbody>
                          {checkedIn.map((t) => (
                            <tr key={t.id}>
                              <td>
                                <span className="team-identity-inline">
                                  <TeamAvatar avatarId={t.avatar} teamName={t.name} size="xs" />
                                  <span>{t.name}</span>
                                </span>
                              </td>
                              <td>{t.code}</td>
                              <td>{t.members.map((m) => m.name).join(', ') || '—'}</td>
                              <td>{formatDate(t.checkedInAt, folderDetail.folder.settings.timezone)}</td>
                              <td>{t.checkedInBy || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()
              )}

              {activeTab === 'participants' && (
                folderDetail.participants.length === 0 ? (
                  <p className="muted">No participants stored in this event folder.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Phone</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {folderDetail.participants.map((p) => (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td>{p.email}</td>
                            <td>{p.phone || '—'}</td>
                            <td>{p.active ? 'Active' : 'Inactive'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {activeTab === 'staff' && (
                <div className="stack">
                  <h4>Judges ({folderDetail.judges.length})</h4>
                  {folderDetail.judges.length === 0 ? (
                    <p className="muted">No judges stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Designation</th>
                            <th>Organization</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.judges.map((j) => (
                            <tr key={j.id}>
                              <td>{j.name}</td>
                              <td>{j.email}</td>
                              <td>{j.designation || '—'}</td>
                              <td>{j.organization || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <h4>Attendance markers ({folderDetail.attendanceMarkers.length})</h4>
                  {folderDetail.attendanceMarkers.length === 0 ? (
                    <p className="muted">No attendance markers stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Phone</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.attendanceMarkers.map((m) => (
                            <tr key={m.id}>
                              <td>{m.name}</td>
                              <td>{m.email}</td>
                              <td>{m.phone || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'rounds' && (
                <div className="stack">
                  <h4>Problem statements ({folderDetail.problems.length})</h4>
                  {folderDetail.problems.length === 0 ? (
                    <p className="muted">No problem statements stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Title</th>
                            <th>Category</th>
                            <th>Selected / Capacity</th>
                            <th>Published</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.problems.map((p) => (
                            <tr key={p.id}>
                              <td>{p.title}</td>
                              <td>{p.category || '—'}</td>
                              <td>
                                {p.selectedCount} / {p.capacity}
                              </td>
                              <td>{p.published ? 'Published' : 'Draft'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <h4>Rounds ({folderDetail.rounds.length})</h4>
                  {folderDetail.rounds.length === 0 ? (
                    <p className="muted">No rounds stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Round</th>
                            <th>Order</th>
                            <th>Max marks</th>
                            <th>Submissions</th>
                            <th>Evaluations</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.rounds.map((r) => (
                            <tr key={r.id}>
                              <td>{r.name}</td>
                              <td>{r.position}</td>
                              <td>{r.maxMarks}</td>
                              <td>{r.submissionsCount}</td>
                              <td>{r.evaluationsCount}</td>
                              <td>{r.completed ? 'Completed' : 'Active'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'submissions' && (
                <div className="stack">
                  <h4>Submissions ({folderDetail.submissions.length})</h4>
                  {folderDetail.submissions.length === 0 ? (
                    <p className="muted">No submissions stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Team</th>
                            <th>Round</th>
                            <th>Project</th>
                            <th>Files</th>
                            <th>Status</th>
                            <th>Updated</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.submissions.map((s) => (
                            <tr key={s.id}>
                              <td>
                                {s.teamName} ({s.teamCode})
                              </td>
                              <td>{s.roundName}</td>
                              <td>{s.title}</td>
                              <td>{s.fileCount}</td>
                              <td className="team-status">{s.status}</td>
                              <td>{formatDate(s.updatedAt, folderDetail.folder.settings.timezone)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <h4>Evaluations ({folderDetail.evaluations.length})</h4>
                  {folderDetail.evaluations.length === 0 ? (
                    <p className="muted">No evaluations stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Team</th>
                            <th>Round</th>
                            <th>Judge</th>
                            <th>Marks</th>
                            <th>Status</th>
                            <th>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.evaluations.map((e) => (
                            <tr key={e.id}>
                              <td>{e.teamName}</td>
                              <td>{e.roundName}</td>
                              <td>{e.judgeName}</td>
                              <td>
                                <strong>
                                  {e.marks} / {e.maxMarks}
                                </strong>
                              </td>
                              <td>{e.submitted ? 'Submitted' : 'Draft'}</td>
                              <td>{e.remarks || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'feedbacks' && (
                <div className="stack">
                  <h4>Round feedbacks ({folderDetail.feedbacks.length})</h4>
                  {folderDetail.feedbacks.length === 0 ? (
                    <p className="muted">No feedbacks stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Team</th>
                            <th>Round</th>
                            <th>Problem</th>
                            <th>Difficulty</th>
                            <th>Judge</th>
                            <th>Event</th>
                            <th>Platform</th>
                            <th>Comments</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.feedbacks.map((fb) => (
                            <tr key={fb.id}>
                              <td>{fb.teamName}</td>
                              <td>{fb.roundName}</td>
                              <td>{fb.problemRating}/5</td>
                              <td className="team-status">{fb.difficulty.replaceAll('_', ' ')}</td>
                              <td>{fb.judgeRating}/5</td>
                              <td>{fb.hackathonRating}/5</td>
                              <td>{fb.platformRating}/5</td>
                              <td>{fb.comments || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <h4>Support requests ({folderDetail.supportTickets.length})</h4>
                  {folderDetail.supportTickets.length === 0 ? (
                    <p className="muted">No support requests stored in this event folder.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Subject</th>
                            <th>Participant</th>
                            <th>Team</th>
                            <th>Topic</th>
                            <th>Messages</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {folderDetail.supportTickets.map((st) => (
                            <tr key={st.id}>
                              <td>{st.subject}</td>
                              <td>{st.participantName}</td>
                              <td>{st.teamName || '—'}</td>
                              <td className="team-status">{st.category}</td>
                              <td>{st.messageCount}</td>
                              <td className="team-status">{st.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'announcements' && (
                folderDetail.announcements.length === 0 ? (
                  <p className="muted">No announcements stored in this event folder.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>Priority</th>
                          <th>Audience</th>
                          <th>Status</th>
                          <th>Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {folderDetail.announcements.map((a) => (
                          <tr key={a.id}>
                            <td>{a.title}</td>
                            <td className="team-status">{a.priority}</td>
                            <td className="team-status">{a.audience}</td>
                            <td>{a.published ? 'Published' : 'Draft'}</td>
                            <td>{formatDate(a.createdAt, folderDetail.folder.settings.timezone)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
