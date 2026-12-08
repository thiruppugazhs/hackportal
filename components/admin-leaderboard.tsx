'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Check,Eye,EyeOff,Globe,RotateCcw,Search,Trophy,X} from 'lucide-react';
import {saveTeamLeaderboardScores,toggleLeaderboardPublication} from '@/app/actions';
import {leaderboardPublishPresets,rank as rankEntries,type LeaderboardPublishPreset,type LeaderboardVisibility} from '@/lib/ranking.mjs';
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
  publishScoreboard: boolean;
  podiumEnabled: boolean;
  revealedPlaces: (1 | 2 | 3)[];
  podiumVisibility: LeaderboardVisibility;
  scoreboardVisibility: LeaderboardVisibility;
};

const PODIUM_REVEAL_BUTTONS: {place: 1 | 2 | 3; label: string; short: string; tier: 'bronze' | 'silver' | 'gold'}[] = [
  {place: 3, label: 'Reveal Third Position', short: '3rd', tier: 'bronze'},
  {place: 2, label: 'Reveal Second Position', short: '2nd', tier: 'silver'},
  {place: 1, label: 'Reveal First Position', short: '1st', tier: 'gold'},
];

type AdminLeaderboardProps = {
  rounds: LeaderboardRoundColumn[];
  teams: LeaderboardTeamRow[];
  published: boolean;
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
  initialSearch = '',
  initialPublishConfig,
}: AdminLeaderboardProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [search, setSearch] = useState(initialSearch);
  const [publishMode, setPublishMode] = useState<'all' | 'custom'>(initialPublishConfig?.mode ?? 'all');
  const [selectedRoundIds, setSelectedRoundIds] = useState<string[]>(initialPublishConfig?.roundIds ?? []);
  const [includeTotal, setIncludeTotal] = useState<boolean>(initialPublishConfig?.includeTotal ?? true);
  const [scoreboardPublished, setScoreboardPublished] = useState<boolean>(
    published ? (initialPublishConfig?.publishScoreboard ?? true) : false,
  );
  const [podiumEnabled, setPodiumEnabled] = useState<boolean>(
    published ? (initialPublishConfig?.podiumEnabled ?? false) : false,
  );
  const [revealedPlaces, setRevealedPlaces] = useState<(1 | 2 | 3)[]>(
    published && initialPublishConfig?.podiumEnabled ? (initialPublishConfig?.revealedPlaces ?? []) : [],
  );
  const [podiumVisibility, setPodiumVisibility] = useState<LeaderboardVisibility>(
    initialPublishConfig?.podiumVisibility ?? {mode: 'all', teamIds: []},
  );
  const [scoreboardVisibility, setScoreboardVisibility] = useState<LeaderboardVisibility>(
    initialPublishConfig?.scoreboardVisibility ?? {mode: 'all', teamIds: []},
  );
  const [pubBusy, setPubBusy] = useState(false);
  const [pubError, setPubError] = useState('');

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [resetRounds, setResetRounds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const initialMode = initialPublishConfig?.mode;
  const initialIncludeTotal = initialPublishConfig?.includeTotal;
  const initialPublishScoreboard = initialPublishConfig?.publishScoreboard;
  const initialPodiumEnabled = initialPublishConfig?.podiumEnabled;
  const initialRoundIdsKey = (initialPublishConfig?.roundIds ?? []).join(',');
  const initialRevealedKey = (initialPublishConfig?.revealedPlaces ?? []).join(',');
  const initialPodiumVisMode = initialPublishConfig?.podiumVisibility?.mode;
  const initialPodiumVisKey = (initialPublishConfig?.podiumVisibility?.teamIds ?? []).join(',');
  const initialScoreboardVisMode = initialPublishConfig?.scoreboardVisibility?.mode;
  const initialScoreboardVisKey = (initialPublishConfig?.scoreboardVisibility?.teamIds ?? []).join(',');

  useEffect(() => {
    if (!initialMode) return;
    setPublishMode(initialMode);
    setSelectedRoundIds(initialRoundIdsKey ? initialRoundIdsKey.split(',') : []);
    setIncludeTotal(initialIncludeTotal ?? true);
    setScoreboardPublished(published ? (initialPublishScoreboard ?? true) : false);
    const nextPodiumEnabled = published ? Boolean(initialPodiumEnabled) : false;
    setPodiumEnabled(nextPodiumEnabled);
    const parsedRevealed = initialRevealedKey
      ? initialRevealedKey.split(',').map(Number).filter((n): n is 1 | 2 | 3 => n === 1 || n === 2 || n === 3)
      : [];
    setRevealedPlaces(nextPodiumEnabled ? parsedRevealed : []);
    setPodiumVisibility(
      initialPodiumVisMode === 'teams' && initialPodiumVisKey
        ? {mode: 'teams', teamIds: initialPodiumVisKey.split(',')}
        : {mode: 'all', teamIds: []},
    );
    setScoreboardVisibility(
      initialScoreboardVisMode === 'teams' && initialScoreboardVisKey
        ? {mode: 'teams', teamIds: initialScoreboardVisKey.split(',')}
        : {mode: 'all', teamIds: []},
    );
  }, [
    published,
    initialMode,
    initialRoundIdsKey,
    initialIncludeTotal,
    initialPublishScoreboard,
    initialPodiumEnabled,
    initialRevealedKey,
    initialPodiumVisMode,
    initialPodiumVisKey,
    initialScoreboardVisMode,
    initialScoreboardVisKey,
  ]);

  const anyLive = scoreboardPublished || podiumEnabled;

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

  const teamChoices = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code)),
    [teams],
  );

  function visibilitySummary(vis: LeaderboardVisibility): string {
    if (vis.mode !== 'teams' || !vis.teamIds.length) return 'All teams';
    const match = teams.find((t) => t.id === vis.teamIds[0]);
    return match ? `${match.name} only` : 'Selected team';
  }

  function buildConfig(
    nextMode: 'all' | 'custom',
    nextRoundIds: string[],
    nextIncludeTotal: boolean,
    nextPublishScoreboard: boolean,
    nextPodiumEnabled: boolean,
    nextRevealedPlaces: (1 | 2 | 3)[],
    nextPodiumVisibility: LeaderboardVisibility,
    nextScoreboardVisibility: LeaderboardVisibility,
  ) {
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
      publishScoreboard: nextPublishScoreboard,
      podiumEnabled: nextPodiumEnabled,
      revealedPlaces: nextPodiumEnabled ? nextRevealedPlaces : [],
      podiumVisibility: nextPodiumVisibility,
      scoreboardVisibility: nextScoreboardVisibility,
      label,
    };
  }

  async function persistPublication(next: {
    mode: 'all' | 'custom';
    roundIds: string[];
    includeTotal: boolean;
    publishScoreboard: boolean;
    podiumEnabled: boolean;
    revealedPlaces: (1 | 2 | 3)[];
    podiumVisibility: LeaderboardVisibility;
    scoreboardVisibility: LeaderboardVisibility;
  }, forceSync = true) {
    if (pubBusy) return;
    const prev = {
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility,
      scoreboardVisibility,
    };

    setPublishMode(next.mode);
    setSelectedRoundIds(next.roundIds);
    setIncludeTotal(next.includeTotal);
    setScoreboardPublished(next.publishScoreboard);
    setPodiumEnabled(next.podiumEnabled);
    setRevealedPlaces(next.podiumEnabled ? next.revealedPlaces : []);
    setPodiumVisibility(next.podiumVisibility);
    setScoreboardVisibility(next.scoreboardVisibility);
    setPubError('');

    const shouldPublish = next.publishScoreboard || next.podiumEnabled;
    if (!forceSync && !shouldPublish && !anyLive) return;

    setPubBusy(true);
    try {
      const result = await toggleLeaderboardPublication(
        shouldPublish,
        buildConfig(
          next.mode,
          next.roundIds,
          next.includeTotal,
          next.publishScoreboard,
          next.podiumEnabled,
          next.revealedPlaces,
          next.podiumVisibility,
          next.scoreboardVisibility,
        ),
      );
      if (!result.ok) {
        setPublishMode(prev.mode);
        setSelectedRoundIds(prev.roundIds);
        setIncludeTotal(prev.includeTotal);
        setScoreboardPublished(prev.publishScoreboard);
        setPodiumEnabled(prev.podiumEnabled);
        setRevealedPlaces(prev.revealedPlaces);
        setPodiumVisibility(prev.podiumVisibility);
        setScoreboardVisibility(prev.scoreboardVisibility);
        setPubError(result.error);
      } else {
        setScoreboardPublished(result.config.publishScoreboard);
        setPodiumEnabled(result.config.podiumEnabled);
        setRevealedPlaces(result.config.revealedPlaces);
        setPodiumVisibility(result.config.podiumVisibility);
        setScoreboardVisibility(result.config.scoreboardVisibility);
      }
    } catch {
      setPublishMode(prev.mode);
      setSelectedRoundIds(prev.roundIds);
      setIncludeTotal(prev.includeTotal);
      setScoreboardPublished(prev.publishScoreboard);
      setPodiumEnabled(prev.podiumEnabled);
      setRevealedPlaces(prev.revealedPlaces);
      setPodiumVisibility(prev.podiumVisibility);
      setScoreboardVisibility(prev.scoreboardVisibility);
      setPubError('Unable to update leaderboard publication. Try again.');
    } finally {
      setPubBusy(false);
    }
  }

  async function handleEnablePodium() {
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled: true,
      revealedPlaces: [],
      podiumVisibility,
      scoreboardVisibility,
    }, true);
  }

  async function handleTogglePodiumPlace(place: 1 | 2 | 3) {
    const exists = revealedPlaces.includes(place);
    const nextRevealed = exists
      ? revealedPlaces.filter((p) => p !== place)
      : ([...revealedPlaces, place].sort((a, b) => a - b) as (1 | 2 | 3)[]);
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled: true,
      revealedPlaces: nextRevealed,
      podiumVisibility,
      scoreboardVisibility,
    }, true);
  }

  async function handleHidePodium() {
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled: false,
      revealedPlaces: [],
      podiumVisibility,
      scoreboardVisibility,
    }, true);
  }

  async function handleChangePodiumVisibility(value: string) {
    const nextVis: LeaderboardVisibility = value === 'all' ? {mode: 'all', teamIds: []} : {mode: 'teams', teamIds: [value]};
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility: nextVis,
      scoreboardVisibility,
    }, false);
  }

  async function handleChangeScoreboardVisibility(value: string) {
    const nextVis: LeaderboardVisibility = value === 'all' ? {mode: 'all', teamIds: []} : {mode: 'teams', teamIds: [value]};
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility,
      scoreboardVisibility: nextVis,
    }, false);
  }

  async function handleToggleCommonLeaderboard() {
    await persistPublication({
      mode: publishMode,
      roundIds: selectedRoundIds,
      includeTotal,
      publishScoreboard: !scoreboardPublished,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility,
      scoreboardVisibility,
    }, true);
  }

  async function syncDisplayOptions(nextMode: 'all' | 'custom', nextRoundIds: string[], nextIncludeTotal: boolean) {
    await persistPublication({
      mode: nextMode,
      roundIds: nextRoundIds,
      includeTotal: nextIncludeTotal,
      publishScoreboard: scoreboardPublished,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility,
      scoreboardVisibility,
    }, false);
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
                className={'health-status ' + (anyLive ? 'health-ok' : 'leaderboard-unpublished')}
                aria-live="polite"
              >
                {anyLive
                  ? [
                      podiumEnabled
                        ? (revealedPlaces.length > 0
                          ? `Podium: ${PODIUM_REVEAL_BUTTONS.filter((b) => revealedPlaces.includes(b.place)).map((b) => b.short).join(', ')} revealed (${visibilitySummary(podiumVisibility)})`
                          : `Podium: Ready (${visibilitySummary(podiumVisibility)})`)
                        : null,
                      scoreboardPublished
                        ? `Common: Published (${activeViewLabel}${includeTotal ? ' + Total' : ''} · ${visibilitySummary(scoreboardVisibility)})`
                        : null,
                    ].filter(Boolean).join(' · ')
                  : 'Unpublished'}
              </span>
            </div>

            <div className="leaderboard-toolbar-actions">
              <Link href={exportHref} className="btn secondary">
                Export CSV
              </Link>
              <button
                type="button"
                className={scoreboardPublished ? 'btn secondary' : 'btn'}
                disabled={pubBusy}
                aria-busy={pubBusy}
                onClick={handleToggleCommonLeaderboard}
              >
                {scoreboardPublished ? <EyeOff size={16} aria-hidden="true" /> : <Globe size={16} aria-hidden="true" />}
                {pubBusy
                  ? 'Updating…'
                  : (scoreboardPublished ? 'Unpublish common leaderboard' : 'Publish common leaderboard')}
              </button>
            </div>
          </div>

          <div className="leaderboard-publish-options leaderboard-podium-controls" role="group" aria-label="Podium reveal controls">
            <span className="leaderboard-publish-label">
              <Trophy size={13} aria-hidden="true" /> Podium
            </span>
            <div className="leaderboard-preset-list">
              {!podiumEnabled ? (
                <button
                  type="button"
                  className="leaderboard-preset-btn is-active"
                  disabled={pubBusy}
                  onClick={handleEnablePodium}
                >
                  <Trophy size={14} aria-hidden="true" />
                  Enable podium
                </button>
              ) : (
                <>
                  {PODIUM_REVEAL_BUTTONS.map((btn) => {
                    const isRevealed = revealedPlaces.includes(btn.place);
                    return (
                      <button
                        key={btn.place}
                        type="button"
                        className={`leaderboard-preset-btn leaderboard-reveal-btn reveal-tier-${btn.tier}${isRevealed ? ' is-active' : ''}`}
                        aria-pressed={isRevealed}
                        disabled={pubBusy}
                        title={isRevealed ? `Click to lower ${btn.short} position` : btn.label}
                        onClick={() => handleTogglePodiumPlace(btn.place)}
                      >
                        {isRevealed && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                        {btn.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="records-action leaderboard-hide-podium-btn"
                    disabled={pubBusy}
                    onClick={handleHidePodium}
                  >
                    Hide podium
                  </button>
                </>
              )}

              <label className="leaderboard-visibility-control">
                <span className="leaderboard-visibility-label">
                  <Eye size={13} aria-hidden="true" /> Visibility
                </span>
                <select
                  aria-label="Podium visibility"
                  disabled={pubBusy}
                  value={podiumVisibility.mode === 'teams' && podiumVisibility.teamIds[0] ? podiumVisibility.teamIds[0] : 'all'}
                  onChange={(e) => handleChangePodiumVisibility(e.target.value)}
                >
                  <option value="all">All teams</option>
                  {teamChoices.length > 0 && (
                    <optgroup label="Specific team only">
                      {teamChoices.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name} ({team.code})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            </div>
          </div>

          <div className="leaderboard-publish-options" role="group" aria-label="Choose what to display in the common leaderboard">
            <span className="leaderboard-publish-label">Common leaderboard</span>
            <div className="leaderboard-preset-list">
              {rounds.length > 0 && presets.map((preset) => {
                const active = isPresetActive(preset);
                return (
                  <button
                    key={preset.key}
                    type="button"
                    className={'leaderboard-preset-btn' + (active ? ' is-active' : '')}
                    aria-pressed={active}
                    disabled={pubBusy}
                    onClick={() => syncDisplayOptions(preset.mode, preset.roundIds, includeTotal)}
                  >
                    {preset.label}
                  </button>
                );
              })}
              {rounds.length > 0 && (
                <button
                  type="button"
                  className={'leaderboard-preset-btn leaderboard-total-btn' + (includeTotal ? ' is-active' : '')}
                  aria-pressed={includeTotal}
                  disabled={pubBusy}
                  onClick={() => syncDisplayOptions(publishMode, selectedRoundIds, !includeTotal)}
                >
                  {includeTotal && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                  Including Total
                </button>
              )}

              <label className="leaderboard-visibility-control">
                <span className="leaderboard-visibility-label">
                  <Eye size={13} aria-hidden="true" /> Visibility
                </span>
                <select
                  aria-label="Common leaderboard visibility"
                  disabled={pubBusy}
                  value={scoreboardVisibility.mode === 'teams' && scoreboardVisibility.teamIds[0] ? scoreboardVisibility.teamIds[0] : 'all'}
                  onChange={(e) => handleChangeScoreboardVisibility(e.target.value)}
                >
                  <option value="all">All teams</option>
                  {teamChoices.length > 0 && (
                    <optgroup label="Specific team only">
                      {teamChoices.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name} ({team.code})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            </div>
          </div>

          {pubError && (
            <p className="error leaderboard-banner" role="alert">
              {pubError}
            </p>
          )}
        </section>

        {podiumEnabled && !isSearching && (
          <LeaderboardPodium
            entries={podiumEntries}
            revealedPlaces={revealedPlaces}
            title={publishMode === 'all' ? 'Top Three' : `${activeViewLabel} Leaders`}
            subtitle={revealedPlaces.length > 0 ? 'Click any revealed team or row below to edit round scores.' : 'Use the podium controls above to rise 3rd, 2nd, and 1st place.'}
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
