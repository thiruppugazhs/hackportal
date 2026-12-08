'use client';

import {useCallback,useEffect,useState} from 'react';
import {createBrowserClient} from '@supabase/ssr';
import {
  canTeamViewLeaderboardPart,
  orderRounds,
  parsePublishedLeaderboard,
  publishedLeaderboardRounds,
  type LeaderboardEntry,
} from '@/lib/ranking.mjs';
import LeaderboardPodium,{type PodiumEntry} from './leaderboard-podium';
import LeaderboardScoreboard,{type ScoreboardRow} from './leaderboard-scoreboard';
import {EmptyState} from './ui';

export type PublishedBoardRow = {
  id: string;
  scope: string;
  published: boolean;
  published_at?: string | null;
  entries: unknown;
};

export type ParticipantLeaderboardRound = {
  id: string;
  name: string;
  position?: number;
};

type ParticipantLeaderboardLiveProps = {
  initialPublications: PublishedBoardRow[];
  rounds: ParticipantLeaderboardRound[];
  viewerTeamId: string | null;
};

export default function ParticipantLeaderboardLive({
  initialPublications,
  rounds,
  viewerTeamId,
}: ParticipantLeaderboardLiveProps) {
  const [publications, setPublications] = useState<PublishedBoardRow[]>(initialPublications);

  useEffect(() => {
    setPublications(initialPublications);
  }, [initialPublications]);

  const fetchLatest = useCallback(async (client: ReturnType<typeof createBrowserClient>) => {
    const {data, error} = await client
      .from('leaderboard_publications')
      .select('id,scope,published,published_at,entries')
      .eq('published', true);
    if (!error && Array.isArray(data)) {
      setPublications(data as PublishedBoardRow[]);
    }
  }, []);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;

    const client = createBrowserClient(url, key);
    let disposed = false;
    let connected = false;

    const applyRow = (row: Partial<PublishedBoardRow> | null, eventType: string) => {
      const rowId = row?.id;
      if (disposed || !rowId) return;
      const rowScope = row.scope;
      setPublications((prev) => {
        if (eventType === 'DELETE' || row.published === false) {
          return prev.filter((item) => item.id !== rowId && item.scope !== rowScope);
        }
        if (row.entries === undefined) {
          void fetchLatest(client);
          return prev;
        }
        const nextRow: PublishedBoardRow = {
          id: rowId,
          scope: String(rowScope || 'overall'),
          published: true,
          published_at: row.published_at ?? null,
          entries: row.entries,
        };
        const exists = prev.some((item) => item.id === nextRow.id || item.scope === nextRow.scope);
        if (exists) {
          return prev.map((item) =>
            item.id === nextRow.id || item.scope === nextRow.scope ? nextRow : item,
          );
        }
        return [...prev, nextRow];
      });
    };

    // Subscribe directly to leaderboard_publications so podium reveals & scoreboard changes
    // arrive over WebSocket in ~150ms without waiting for a full SSR page refresh.
    const channel = client
      .channel('participant-leaderboard-instant')
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'leaderboard_publications'},
        (payload) => {
          if (payload.eventType === 'DELETE') {
            applyRow(payload.old as Partial<PublishedBoardRow>, 'DELETE');
          } else {
            applyRow(payload.new as Partial<PublishedBoardRow>, payload.eventType);
          }
        },
      )
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'workspace_updates'},
        (payload) => {
          const topic = String((payload.new as {topic?: string} | null)?.topic || '');
          if (topic === 'leaderboard_publications') {
            void fetchLatest(client);
          }
        },
      )
      .subscribe((status) => {
        connected = status === 'SUBSCRIBED';
        if (connected && !disposed) {
          void fetchLatest(client);
        }
      });

    // Lightweight fallback poll only if Realtime WebSocket is blocked/disconnected.
    const fallbackInterval = setInterval(() => {
      if (!disposed && !connected && document.visibilityState === 'visible') {
        void fetchLatest(client);
      }
    }, 3500);

    const onWake = () => {
      if (!disposed && document.visibilityState === 'visible') {
        void fetchLatest(client);
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);

    return () => {
      disposed = true;
      clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      void client.removeChannel(channel);
    };
  }, [fetchLatest]);

  const roundName = (id: string) => rounds.find((r) => r.id === id)?.name || 'Round';

  const renderedBoards = publications
    .filter((publication) => publication.published)
    .flatMap((publication) => {
      const parsed = parsePublishedLeaderboard(publication.entries);
      const canSeePodium = publication.scope === 'overall'
        ? canTeamViewLeaderboardPart(parsed.podiumVisibility, viewerTeamId)
        : true;
      const canSeeScoreboard = publication.scope === 'overall'
        ? canTeamViewLeaderboardPart(parsed.scoreboardVisibility, viewerTeamId)
        : true;
      const showPodium = (publication.scope === 'overall' ? parsed.podiumEnabled : parsed.entries.length > 0) && canSeePodium;
      const showScoreboard = (publication.scope === 'overall' ? parsed.publishScoreboard : true) && canSeeScoreboard;
      if (!showPodium && !showScoreboard) return [];

      const entries = parsed.entries as (LeaderboardEntry & {id?: string; number?: number; avatar?: string | null})[];
      const columns = publishedLeaderboardRounds(entries, rounds, parsed.roundIds);
      const orderedColumns = publication.scope === 'overall' ? orderRounds(columns) : [];
      const showTotal = publication.scope === 'overall' ? parsed.includeTotal : true;
      const heading = publication.scope === 'overall'
        ? (parsed.mode === 'custom' && parsed.label ? parsed.label : 'Overall rankings')
        : roundName(publication.scope);
      const podiumTitle = publication.scope === 'overall'
        ? (parsed.mode === 'custom' && parsed.label ? `${parsed.label} Leaders` : 'Top Three')
        : `${roundName(publication.scope)} Leaders`;

      const podiumEntries: PodiumEntry[] = parsed.podiumEntries.map((entry, idx) => ({
        slot: entry.slot,
        id: entry.id || `${publication.id}-podium-${entry.slot}-${idx}`,
        name: entry.name,
        code: entry.number !== undefined ? 'HACK-' + String(entry.number).padStart(4, '0') : undefined,
        avatar: entry.avatar ?? null,
        rank: entry.rank ?? entry.slot,
        total: entry.score ?? 0,
      }));

      const scoreboardRows: ScoreboardRow[] = entries.map((entry, idx) => {
        const finalized = new Map((entry.scores ?? []).filter((sc) => sc.complete).map((sc) => [sc.round_id, sc.score]));
        return {
          id: entry.id || `${publication.id}-row-${idx}`,
          rank: entry.rank,
          name: entry.name,
          code: entry.number !== undefined ? 'HACK-' + String(entry.number).padStart(4, '0') : undefined,
          avatar: entry.avatar ?? null,
          scores: orderedColumns.map((col) => ({value: finalized.get(col.id) ?? null})),
          total: entry.score,
        };
      });

      return [
        <section className="stack" key={publication.id}>
          <div className="row">
            <h2>{heading}</h2>
          </div>
          {showPodium && (
            <LeaderboardPodium
              entries={podiumEntries}
              revealedPlaces={publication.scope === 'overall' ? parsed.revealedPlaces : undefined}
              title={podiumTitle}
            />
          )}
          {showScoreboard && (
            <LeaderboardScoreboard
              roundNames={orderedColumns.map((col) => col.name)}
              totalLabel={publication.scope === 'overall' ? 'Total' : 'Round score'}
              showTotal={showTotal}
              rows={scoreboardRows}
              emptyMessage="No rankings published yet."
            />
          )}
        </section>,
      ];
    });

  if (!renderedBoards.length) {
    return (
      <div className="card">
        <EmptyState>Leaderboard has not been published yet.</EmptyState>
      </div>
    );
  }

  return <>{renderedBoards}</>;
}
