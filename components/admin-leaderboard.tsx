'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {EyeOff,Globe,RotateCcw,Search,X} from 'lucide-react';
import {saveTeamLeaderboardScores,toggleLeaderboardPublication} from '@/app/actions';
import {EmptyState} from './ui';
import LeaderboardPodium,{type PodiumEntry} from './leaderboard-podium';

export type LeaderboardRoundColumn = {
  id: string;
  name: string;
  position: number;
  max_marks: number;
};

export type LeaderboardTeamRoundScore = {
  roundId: string;
  score: number | null;
  average: number | null;
  complete: boolean;
  overridden: boolean;
  overrideReason: string | null;
  evaluated: number;
  expected: number;
};

export type LeaderboardTeamRow = {
  id: string;
  code: string;
  name: string;
  rank: number | null;
  total: number | null;
  rounds: Record<string, LeaderboardTeamRoundScore>;
};

type AdminLeaderboardProps = {
  rounds: LeaderboardRoundColumn[];
  teams: LeaderboardTeamRow[];
  published: boolean;
  publishedAt?: string | null;
  initialSearch?: string;
};

const toCents = (value: number) => Math.round((value + Number.EPSILON) * 100);

function initialInputValue(cell?: LeaderboardTeamRoundScore): string {
  if (cell?.complete && cell.score !== null && cell.score !== undefined) {
    return String(cell.score);
  }
  return '';
}

function judgeRevertedValue(cell?: LeaderboardTeamRoundScore): string {
  if (cell && cell.expected > 0 && cell.evaluated === cell.expected && cell.average !== null) {
    return String(cell.average);
  }
  return '';
}

export default function AdminLeaderboard({
  rounds,
  teams,
  published,
  publishedAt,
  initialSearch = '',
}: AdminLeaderboardProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [search, setSearch] = useState(initialSearch);
  const [isPublished, setIsPublished] = useState(published);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubError, setPubError] = useState('');

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [resetRounds, setResetRounds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setIsPublished(published);
  }, [published]);

  const activeTeam = useMemo(
    () => (selectedTeamId ? teams.find((team) => team.id === selectedTeamId) ?? null : null),
    [selectedTeamId, teams],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeTeam && !dialog.open) {
      dialog.showModal();
    } else if (!activeTeam && dialog.open) {
      dialog.close();
    }
  }, [activeTeam]);

  const filteredTeams = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return teams;
    return teams.filter(
      (team) =>
        team.name.toLowerCase().includes(query) ||
        team.code.toLowerCase().includes(query),
    );
  }, [search, teams]);

  function openTeamDialog(team: LeaderboardTeamRow) {
    const nextDraft: Record<string, string> = {};
    let existingReason = '';
    for (const round of rounds) {
      const cell = team.rounds[round.id];
      nextDraft[round.id] = initialInputValue(cell);
      if (!existingReason && cell?.overridden && cell.overrideReason && cell.overrideReason !== 'Admin score adjustment') {
        existingReason = cell.overrideReason;
      }
    }
    setDraftMarks(nextDraft);
    setResetRounds(new Set());
    setReason(existingReason);
    setSaveError('');
    setSelectedTeamId(team.id);
  }

  function closeDialog() {
    if (saving) return;
    setSelectedTeamId(null);
    setSaveError('');
  }

  async function handleTogglePublish() {
    if (pubBusy) return;
    setPubBusy(true);
    setPubError('');
    const nextState = !isPublished;
    try {
      const result = await toggleLeaderboardPublication(nextState);
      if (!result.ok) {
        setPubError(result.error);
      } else {
        setIsPublished(result.published);
        router.refresh();
      }
    } catch {
      setPubError('Unable to update leaderboard publication. Try again.');
    } finally {
      setPubBusy(false);
    }
  }

  const pendingChanges = useMemo(() => {
    if (!activeTeam) return {updates: [] as {roundId: string; marks: string | null}[], validationError: ''};
    const updates: {roundId: string; marks: string | null}[] = [];
    for (const round of rounds) {
      const cell = activeTeam.rounds[round.id];
      const initialVal = initialInputValue(cell);
      const currentVal = (draftMarks[round.id] ?? '').trim();
      const isReset = resetRounds.has(round.id);

      if (isReset) {
        const reverted = judgeRevertedValue(cell);
        if (currentVal === reverted) {
          updates.push({roundId: round.id, marks: null});
          continue;
        }
      }

      if (currentVal === '') {
        if (cell?.overridden) {
          updates.push({roundId: round.id, marks: null});
        } else if (initialVal !== '') {
          return {
            updates: [],
            validationError: `${round.name}: Enter a score between 0 and ${round.max_marks}.`,
          };
        }
        continue;
      }

      const parsed = Number(currentVal);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > round.max_marks) {
        return {
          updates: [],
          validationError: `${round.name}: Enter a score between 0 and ${round.max_marks}.`,
        };
      }

      if (initialVal !== '' && toCents(parsed) === toCents(Number(initialVal)) && !isReset) {
        continue;
      }

      updates.push({roundId: round.id, marks: currentVal});
    }
    return {updates, validationError: ''};
  }, [activeTeam, draftMarks, resetRounds, rounds]);

  const previewTotal = useMemo(() => {
    if (!activeTeam) return {total: null as number | null, maxTotal: 0};
    let sumCents = 0;
    let hasAny = false;
    let maxTotal = 0;
    for (const round of rounds) {
      maxTotal += round.max_marks;
      const raw = (draftMarks[round.id] ?? '').trim();
      if (raw !== '') {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0) {
          sumCents += toCents(num);
          hasAny = true;
        }
      }
    }
    return {total: hasAny ? sumCents / 100 : null, maxTotal};
  }, [activeTeam, draftMarks, rounds]);

  async function handleSaveScores(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTeam || saving) return;
    if (pendingChanges.validationError) {
      setSaveError(pendingChanges.validationError);
      return;
    }
    if (!pendingChanges.updates.length) {
      closeDialog();
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      const result = await saveTeamLeaderboardScores({
        teamId: activeTeam.id,
        updates: pendingChanges.updates,
        reason,
      });
      if (!result.ok) {
        setSaveError(result.error);
      } else {
        setSelectedTeamId(null);
        router.refresh();
      }
    } catch {
      setSaveError('Unable to save scores. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const isSearching = Boolean(search.trim());
  const podiumTeams = useMemo(
    () => (isSearching ? [] : teams.filter((t) => t.rank !== null && t.total !== null).slice(0, 3)),
    [isSearching, teams],
  );
  const podiumIds = useMemo(() => new Set(podiumTeams.map((t) => t.id)), [podiumTeams]);
  const podiumEntries: PodiumEntry[] = useMemo(
    () =>
      podiumTeams.map((team) => ({
        id: team.id,
        name: team.name,
        code: team.code,
        rank: team.rank ?? 1,
        total: team.total ?? 0,
        rounds: rounds.map((round) => {
          const cell = team.rounds[round.id];
          return {
            label: round.name,
            score: cell?.complete ? cell.score : null,
          };
        }),
      })),
    [podiumTeams, rounds],
  );
  const tableTeams = useMemo(
    () => (isSearching ? filteredTeams : filteredTeams.filter((t) => !podiumIds.has(t.id))),
    [filteredTeams, isSearching, podiumIds],
  );

  return (
    <>
      <div className="stack">
        <section className="records-panel leaderboard-header-panel" aria-label="Leaderboard controls">
          <div className="records-toolbar">
            <div className="records-search" role="search" aria-label="Leaderboard">
              <div className="records-search-field">
                <input
                  type="search"
                  aria-label="Search teams in leaderboard"
                  placeholder="Search by team or ID…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button type="button" aria-label="Search" tabIndex={-1}>
                  <Search size={17} aria-hidden="true" />
                </button>
              </div>
              {isSearching && (
                <button
                  type="button"
                  className="records-action"
                  onClick={() => setSearch('')}
                >
                  Clear
                </button>
              )}
              <span
                className={'health-status ' + (isPublished ? 'health-ok' : 'leaderboard-unpublished')}
                aria-live="polite"
              >
                {isPublished ? 'Published' : 'Unpublished'}
                {isPublished && publishedAt ? ` · ${publishedAt}` : ''}
              </span>
            </div>

            <div className="leaderboard-toolbar-actions">
              <Link href="/api/export/leaderboard?scope=overall" className="btn secondary">
                Export CSV
              </Link>
              <button
                type="button"
                className={isPublished ? 'btn secondary' : 'btn'}
                disabled={pubBusy}
                aria-busy={pubBusy}
                onClick={handleTogglePublish}
              >
                {isPublished ? <EyeOff size={16} aria-hidden="true" /> : <Globe size={16} aria-hidden="true" />}
                {pubBusy
                  ? (isPublished ? 'Unpublishing…' : 'Publishing…')
                  : (isPublished ? 'Unpublish leaderboard' : 'Publish leaderboard')}
              </button>
            </div>
          </div>

          {pubError && (
            <p className="error leaderboard-banner" role="alert">
              {pubError}
            </p>
          )}
        </section>

        {podiumEntries.length > 0 && (
          <LeaderboardPodium
            entries={podiumEntries}
            title="Top Three Champions"
            subtitle="Click any team on the podium or in the standings below to view and edit round scores."
            interactive
            onSelectTeam={(teamId) => {
              const target = teams.find((t) => t.id === teamId);
              if (target) openTeamDialog(target);
            }}
          />
        )}

        {(tableTeams.length > 0 || podiumEntries.length === 0) && (
          <section className="records-panel" aria-label="Leaderboard standings">
            {podiumEntries.length > 0 && !isSearching && (
              <div className="leaderboard-list-heading">
                <h3>Standings</h3>
                <span className="muted">Positions 4 and below</span>
              </div>
            )}
            <div className="records-scroll" tabIndex={0} role="region" aria-label="Leaderboard table">
              <table aria-label="Leaderboard">
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Team</th>
                    {rounds.map((round) => (
                      <th key={round.id} scope="col">{round.name}</th>
                    ))}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {tableTeams.length ? tableTeams.map((team) => (
                    <tr
                      key={team.id}
                      className="leaderboard-row"
                      onClick={() => openTeamDialog(team)}
                    >
                      <td className="leaderboard-rank">
                        {team.rank !== null ? (
                          <span className="leaderboard-rank-chip">{team.rank}</span>
                        ) : '—'}
                      </td>
                      <th scope="row">
                        <button
                          type="button"
                          className="leaderboard-team-trigger"
                          aria-haspopup="dialog"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTeamDialog(team);
                          }}
                        >
                          <span className="leaderboard-team-name">{team.name}</span>
                          <span className="leaderboard-team-code">{team.code}</span>
                        </button>
                      </th>
                      {rounds.map((round) => {
                        const cell = team.rounds[round.id];
                        const value = cell?.complete ? cell.score : null;
                        return (
                          <td key={round.id} className="leaderboard-score-cell">
                            {value !== null && value !== undefined ? (
                              <span
                                className="leaderboard-score-value"
                                title={cell?.overridden ? 'Edited by organizer' : undefined}
                              >
                                {value}
                                {cell?.overridden && (
                                  <span className="leaderboard-edited-dot" aria-label="Edited" />
                                )}
                              </span>
                            ) : '—'}
                          </td>
                        );
                      })}
                      <td className="leaderboard-total-cell">
                        <strong>{team.total !== null && team.total !== undefined ? team.total : '—'}</strong>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={rounds.length + 3}>
                        <EmptyState>
                          {isSearching ? 'No matching teams.' : 'No approved teams yet.'}
                        </EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <dialog
        ref={dialogRef}
        className="profile-dialog leaderboard-dialog"
        aria-label={activeTeam ? `${activeTeam.name} scores` : 'Team scores'}
        onClose={() => {
          setSelectedTeamId(null);
          setSaveError('');
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeDialog();
        }}
      >
        {activeTeam && (
          <div className="profile-dialog-body">
            <button
              className="dialog-close"
              type="button"
              aria-label="Close score details"
              onClick={closeDialog}
              disabled={saving}
            >
              <X size={20} />
            </button>

            <section className="record-detail stack">
              <header className="leaderboard-dialog-header">
                <h2>{activeTeam.name}</h2>
                <p className="muted">
                  {activeTeam.code} · {activeTeam.rank !== null ? `Rank #${activeTeam.rank}` : 'Unranked'}
                </p>
              </header>

              <div className="leaderboard-dialog-summary">
                <div>
                  <span className="muted">Total score</span>
                  <strong>
                    {previewTotal.total !== null ? previewTotal.total : '—'}
                    {rounds.length > 0 && <small className="muted"> / {previewTotal.maxTotal}</small>}
                  </strong>
                </div>
                <div>
                  <span className="muted">Rounds</span>
                  <strong>{rounds.length}</strong>
                </div>
              </div>

              {rounds.length === 0 ? (
                <EmptyState>No rounds created yet. Create a round first to record or edit scores.</EmptyState>
              ) : (
                <form className="stack" onSubmit={handleSaveScores} noValidate>
                  <div className="leaderboard-round-list">
                    {rounds.map((round) => {
                      const cell = activeTeam.rounds[round.id];
                      const isOverridden = Boolean(cell?.overridden && !resetRounds.has(round.id));
                      let detailText = 'No judge evaluations yet';
                      if (cell && cell.evaluated > 0) {
                        detailText = `Judge avg: ${cell.average} (${cell.evaluated}/${cell.expected} judges${cell.complete || cell.overridden ? '' : ' · Pending'})`;
                      } else if (cell && cell.expected > 0) {
                        detailText = `Awaiting evaluation (0/${cell.expected} judges)`;
                      }

                      return (
                        <div className="leaderboard-round-row" key={round.id}>
                          <div className="leaderboard-round-info">
                            <div className="leaderboard-round-title">
                              <strong>{round.name}</strong>
                              <span className="muted">Max {round.max_marks}</span>
                              {isOverridden && <span className="leaderboard-edited-note">· Edited</span>}
                            </div>
                            <p className="muted">{detailText}</p>
                            {isOverridden && (
                              <button
                                type="button"
                                className="records-action leaderboard-reset-btn"
                                disabled={saving}
                                onClick={() => {
                                  const reverted = judgeRevertedValue(cell);
                                  setDraftMarks((prev) => ({...prev, [round.id]: reverted}));
                                  setResetRounds((prev) => new Set(prev).add(round.id));
                                  setSaveError('');
                                }}
                              >
                                <RotateCcw size={13} aria-hidden="true" /> Reset to judge score
                              </button>
                            )}
                          </div>

                          <div className="leaderboard-round-input">
                            <input
                              type="number"
                              min={0}
                              max={round.max_marks}
                              step="0.01"
                              placeholder="—"
                              aria-label={`${round.name} score`}
                              value={draftMarks[round.id] ?? ''}
                              disabled={saving}
                              onChange={(e) => {
                                const value = e.target.value;
                                setDraftMarks((prev) => ({...prev, [round.id]: value}));
                                setResetRounds((prev) => {
                                  if (!prev.has(round.id)) return prev;
                                  const next = new Set(prev);
                                  next.delete(round.id);
                                  return next;
                                });
                                setSaveError('');
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <label>
                    Adjustment note (optional)
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Optional reason for editing scores"
                      maxLength={300}
                      disabled={saving}
                    />
                  </label>

                  {saveError && (
                    <p className="error" role="alert">
                      {saveError}
                    </p>
                  )}

                  <div className="leaderboard-dialog-actions">
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={closeDialog}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn"
                      disabled={saving || (!pendingChanges.updates.length && !pendingChanges.validationError)}
                      aria-busy={saving}
                    >
                      {saving ? 'Saving…' : 'Save scores'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}
      </dialog>
    </>
  );
}
