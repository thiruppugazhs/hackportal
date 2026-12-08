'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Check,EyeOff,Globe,RotateCcw,Search,X} from 'lucide-react';
import {saveTeamLeaderboardScores,toggleLeaderboardPublication} from '@/app/actions';
import {leaderboardPublishPresets,rank as rankEntries,type LeaderboardPublishPreset} from '@/lib/ranking.mjs';
import {EmptyState} from './ui';
import LeaderboardPodium,{type PodiumEntry} from './leaderboard-podium';
import LeaderboardScoreboard,{type ScoreboardRow} from './leaderboard-scoreboard';
import TeamAvatar from './team-avatar';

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
  avatar?: string | null;
  rank: number | null;
  total: number | null;
  rounds: Record<string, LeaderboardTeamRoundScore>;
};

export type AdminPublishConfig = {
  mode: 'all' | 'custom';
  roundIds: string[];
  includeTotal: boolean;
};

type AdminLeaderboardProps = {
  rounds: LeaderboardRoundColumn[];
  teams: LeaderboardTeamRow[];
  published: boolean;
  publishedAt?: string | null;
  initialSearch?: string;
  initialPublishConfig?: AdminPublishConfig;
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
  initialPublishConfig,
}: AdminLeaderboardProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [search, setSearch] = useState(initialSearch);
  const [isPublished, setIsPublished] = useState(published);
  const [publishMode, setPublishMode] = useState<'all' | 'custom'>(initialPublishConfig?.mode ?? 'all');
  const [selectedRoundIds, setSelectedRoundIds] = useState<string[]>(initialPublishConfig?.roundIds ?? []);
  const [includeTotal, setIncludeTotal] = useState<boolean>(initialPublishConfig?.includeTotal ?? true);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubError, setPubError] = useState('');

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [resetRounds, setResetRounds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const initialRoundIdsKey = (initialPublishConfig?.roundIds ?? []).join(',');
  useEffect(() => {
    setIsPublished(published);
  }, [published]);

  useEffect(() => {
    if (!initialPublishConfig) return;
    setPublishMode(initialPublishConfig.mode);
    setSelectedRoundIds(initialPublishConfig.roundIds);
    setIncludeTotal(initialPublishConfig.includeTotal);
  }, [initialPublishConfig?.mode, initialRoundIdsKey, initialPublishConfig?.includeTotal]); // eslint-disable-line react-hooks/exhaustive-deps

  const presets = useMemo(() => leaderboardPublishPresets(rounds), [rounds]);

  const visibleRounds = useMemo(() => {
    if (publishMode === 'custom' && selectedRoundIds.length > 0) {
      const allowed = new Set(selectedRoundIds);
      const matched = rounds.filter((round) => allowed.has(round.id));
      if (matched.length > 0) return matched;
    }
    return rounds;
  }, [publishMode, rounds, selectedRoundIds]);

  const displayedTeams = useMemo(() => {
    const rankedInputs: (LeaderboardTeamRow & {score: number})[] = [];
    const unranked: LeaderboardTeamRow[] = [];

    for (const team of teams) {
      let sumCents = 0;
      let hasAny = false;
      for (const round of visibleRounds) {
        const cell = team.rounds[round.id];
        if (cell?.complete && cell.score !== null && cell.score !== undefined) {
          sumCents += toCents(cell.score);
          hasAny = true;
        }
      }
      if (hasAny) {
        rankedInputs.push({...team, score: sumCents / 100});
      } else {
        unranked.push({...team, rank: null, total: null});
      }
    }

    const ranked = rankEntries(rankedInputs).map((entry) => ({
      ...entry,
      total: entry.score,
      rank: entry.rank,
    }));
    unranked.sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
    return [...ranked, ...unranked];
  }, [teams, visibleRounds]);

  const activeTeam = useMemo(
    () => (selectedTeamId ? displayedTeams.find((team) => team.id === selectedTeamId) ?? null : null),
    [selectedTeamId, displayedTeams],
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
    if (!query) return displayedTeams;
    return displayedTeams.filter(
      (team) =>
        team.name.toLowerCase().includes(query) ||
        team.code.toLowerCase().includes(query),
    );
  }, [search, displayedTeams]);

  const activeViewLabel = useMemo(() => {
    if (publishMode === 'all' || visibleRounds.length === rounds.length) {
      return publishMode === 'all' ? 'All rounds' : visibleRounds.map((r) => r.name).join(' and ');
    }
    return visibleRounds.map((r) => r.name).join(' and ');
  }, [publishMode, rounds.length, visibleRounds]);

  function isPresetActive(preset: LeaderboardPublishPreset): boolean {
    if (preset.mode === 'all') {
      return publishMode === 'all';
    }
    if (publishMode !== 'custom') return false;
    if (preset.roundIds.length !== visibleRounds.length) return false;
    return preset.roundIds.every((id, idx) => visibleRounds[idx]?.id === id);
  }

  function buildConfig(nextMode: 'all' | 'custom', nextRoundIds: string[], nextIncludeTotal: boolean) {
    const resolvedRounds = nextMode === 'custom' && nextRoundIds.length > 0
      ? rounds.filter((round) => nextRoundIds.includes(round.id))
      : rounds;
    const label = nextMode === 'all'
      ? 'All rounds'
      : resolvedRounds.map((round) => round.name).join(' and ');
    return {
      mode: nextMode,
      roundIds: nextMode === 'custom' ? resolvedRounds.map((round) => round.id) : [],
      includeTotal: nextIncludeTotal,
      label,
    };
  }

  async function syncPublicationConfig(nextMode: 'all' | 'custom', nextRoundIds: string[], nextIncludeTotal: boolean) {
    if (pubBusy) return;
    const prevMode = publishMode;
    const prevRoundIds = selectedRoundIds;
    const prevIncludeTotal = includeTotal;

    setPublishMode(nextMode);
    setSelectedRoundIds(nextRoundIds);
    setIncludeTotal(nextIncludeTotal);
    setPubError('');

    if (!isPublished) return;

    setPubBusy(true);
    try {
      const result = await toggleLeaderboardPublication(true, buildConfig(nextMode, nextRoundIds, nextIncludeTotal));
      if (!result.ok) {
        setPublishMode(prevMode);
        setSelectedRoundIds(prevRoundIds);
        setIncludeTotal(prevIncludeTotal);
        setPubError(result.error);
      } else {
        router.refresh();
      }
    } catch {
      setPublishMode(prevMode);
      setSelectedRoundIds(prevRoundIds);
      setIncludeTotal(prevIncludeTotal);
      setPubError('Unable to update published leaderboard options. Try again.');
    } finally {
      setPubBusy(false);
    }
  }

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
      const result = await toggleLeaderboardPublication(
        nextState,
        nextState ? buildConfig(publishMode, selectedRoundIds, includeTotal) : undefined,
      );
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
    () => (isSearching ? [] : displayedTeams.filter((t) => t.rank !== null && t.total !== null).slice(0, 3)),
    [isSearching, displayedTeams],
  );
  const podiumEntries: PodiumEntry[] = useMemo(
    () =>
      podiumTeams.map((team) => ({
        id: team.id,
        name: team.name,
        code: team.code,
        avatar: team.avatar,
        rank: team.rank ?? 1,
        total: team.total ?? 0,
      })),
    [podiumTeams],
  );
  const scoreboardRows: ScoreboardRow[] = useMemo(
    () =>
      filteredTeams.map((team) => ({
        id: team.id,
        rank: team.rank,
        name: team.name,
        code: team.code,
        avatar: team.avatar,
        scores: visibleRounds.map((round) => {
          const cell = team.rounds[round.id];
          return {
            value: cell?.complete ? cell.score : null,
            overridden: cell?.overridden,
          };
        }),
        total: team.total,
      })),
    [filteredTeams, visibleRounds],
  );

  const exportHref = useMemo(() => {
    const params = new URLSearchParams({scope: 'overall'});
    if (publishMode === 'custom' && visibleRounds.length > 0) {
      params.set('roundIds', visibleRounds.map((round) => round.id).join(','));
    }
    if (!includeTotal) {
      params.set('includeTotal', 'false');
    }
    return `/api/export/leaderboard?${params.toString()}`;
  }, [includeTotal, publishMode, visibleRounds]);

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
                {rounds.length > 0 ? ` · ${activeViewLabel}${includeTotal ? ' + Total' : ''}` : ''}
                {isPublished && publishedAt ? ` · ${publishedAt}` : ''}
              </span>
            </div>

            <div className="leaderboard-toolbar-actions">
              <Link href={exportHref} className="btn secondary">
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
                  ? (isPublished ? 'Updating…' : 'Publishing…')
                  : (isPublished ? 'Unpublish leaderboard' : 'Publish leaderboard')}
              </button>
            </div>
          </div>

          {rounds.length > 0 && (
            <div className="leaderboard-publish-options" role="group" aria-label="Choose what to display in the leaderboard">
              <span className="leaderboard-publish-label">Display in leaderboard</span>
              <div className="leaderboard-preset-list">
                {presets.map((preset) => {
                  const active = isPresetActive(preset);
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      className={'leaderboard-preset-btn' + (active ? ' is-active' : '')}
                      aria-pressed={active}
                      disabled={pubBusy}
                      onClick={() => syncPublicationConfig(preset.mode, preset.roundIds, includeTotal)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={'leaderboard-preset-btn leaderboard-total-btn' + (includeTotal ? ' is-active' : '')}
                  aria-pressed={includeTotal}
                  disabled={pubBusy}
                  onClick={() => syncPublicationConfig(publishMode, selectedRoundIds, !includeTotal)}
                >
                  {includeTotal && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                  Including Total
                </button>
              </div>
            </div>
          )}

          {pubError && (
            <p className="error leaderboard-banner" role="alert">
              {pubError}
            </p>
          )}
        </section>

        {podiumEntries.length > 0 && (
          <LeaderboardPodium
            entries={podiumEntries}
            title={publishMode === 'all' ? 'Top Three' : `${activeViewLabel} Leaders`}
            subtitle="Click any team on the podium or in the list below to edit round scores."
            interactive
            onSelectTeam={(teamId) => {
              const target = displayedTeams.find((t) => t.id === teamId);
              if (target) openTeamDialog(target);
            }}
          />
        )}

        <LeaderboardScoreboard
          roundNames={visibleRounds.map((round) => round.name)}
          showTotal={includeTotal}
          rows={scoreboardRows}
          emptyMessage={isSearching ? 'No matching teams.' : 'No approved teams yet.'}
          onSelectTeam={(teamId) => {
            const target = displayedTeams.find((t) => t.id === teamId);
            if (target) openTeamDialog(target);
          }}
        />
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
                <div className="team-identity-inline">
                  <TeamAvatar avatarId={activeTeam.avatar} teamName={activeTeam.name} size="md" />
                  <div>
                    <h2>{activeTeam.name}</h2>
                    <p className="muted">
                      {activeTeam.code} · {activeTeam.rank !== null ? `Rank #${activeTeam.rank}` : 'Unranked'}
                    </p>
                  </div>
                </div>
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
