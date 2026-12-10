'use client';

import {useEffect, useState} from 'react';
import {createBrowserClient} from '@supabase/ssr';
import {Timer} from 'lucide-react';

export default function HackathonCountdown() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;

    const client = createBrowserClient(url, key);
    let disposed = false;
    let request = 0;
    const readDeadline = async () => {
      const revision = ++request;
      const {data, error} = await client.from('event_settings')
        .select('countdown_ends_at').eq('id', true).eq('countdown_published', true).maybeSingle();
      if (error || disposed || revision !== request) return;
      const deadline = Date.parse(data?.countdown_ends_at ?? '');
      setNow(Date.now());
      setEndsAt(Number.isFinite(deadline) ? deadline : null);
    };
    const refresh = () => {
      if (document.visibilityState === 'visible') void readDeadline();
    };
    const channel = client.channel('hackathon-countdown')
      .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'workspace_updates', filter: 'topic=eq.event_settings'}, refresh)
      .subscribe(status => {
        if (status === 'SUBSCRIBED') refresh();
      });
    refresh();
    const poll = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      disposed = true;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      void client.removeChannel(channel);
    };
  }, []);

  const running = endsAt !== null && now < endsAt;
  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, [running]);

  if (endsAt === null) return null;
  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const time = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  return (
    <div className="hackathon-countdown" role="timer" aria-label="Hackathon time remaining">
      <Timer size={16} aria-hidden="true" />
      <span className="countdown-label">Hackathon</span>
      <strong>{running ? time : 'Ended'}</strong>
    </div>
  );
}
