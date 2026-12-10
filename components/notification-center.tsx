'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {createBrowserClient} from '@supabase/ssr';
import {Bell,Megaphone,X} from 'lucide-react';
import {useRouter} from 'next/navigation';
import {navigation} from '@/lib/navigation';
import {notificationDelivery} from '@/lib/notification-delivery.mjs';

type PortalNotice = {
  id: string;
  kind: 'announcement' | 'activity';
  title: string;
  body: string;
  section: string;
  created_at: string;
  notification_reads: {read_at: string}[];
};

async function systemNotice(n: PortalNotice, role: string, userId: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || notificationDelivery(n.kind, role) !== 'system') return;
  const key = 'hackportal:system:' + userId + ':' + n.id;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {}
  const path = '/' + role + '/announcements';
  const options = {body: n.body.slice(0, 180), tag: n.id, data: {path}};
  try {
    if ('serviceWorker' in navigator) {
      const registration =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.register('/notification-worker.js'));
      await registration.showNotification(n.title, options);
      return;
    }
  } catch {
    /* Desktop browsers can still use their direct notification API. */
  }
  try {
    const message = new Notification(n.title, options);
    message.onclick = () => {
      window.focus();
      window.location.assign(path);
      message.close();
    };
  } catch {
    /* In-site notification remains available. */
  }
}

export default function NotificationCenter({
  role,
  userId,
  accountCreatedAt,
}: {
  role: string;
  userId: string;
  accountCreatedAt?: string | null;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const announcementDialog = useRef<HTMLDialogElement>(null);
  const announcementTitleId = useId();
  const [items, setItems] = useState<PortalNotice[]>([]);
  const [sessionUnread, setSessionUnread] = useState<Set<string>>(new Set());
  const [permission, setPermission] = useState('unknown');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<PortalNotice | null>(null);
  const [announcements, setAnnouncements] = useState<PortalNotice[]>([]);
  const announcement = announcements[0];
  const refreshRef = useRef<() => void>(() => {});
  const unread = items.filter((n) => !n.notification_reads?.length).length;

  useEffect(() => {
    setItems([]);
    setToast(null);
    setAnnouncements([]);
    const currentPermission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    setPermission(currentPermission);
    if (currentPermission === 'granted' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/notification-worker.js').catch(() => {});
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    const c = createBrowserClient(url, key);
    let disposed = false;
    let first = true;
    let loading = false;
    let pending = false;
    const seen = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();

    const load = async () => {
      if (disposed) return;
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
      try {
        let query = c
          .from('portal_notifications')
          .select('id,kind,title,body,section,created_at,notification_reads(read_at)')
          .order('created_at', {ascending: false})
          .limit(60);
        if (accountCreatedAt) {
          query = query.gte('created_at', accountCreatedAt);
        }
        const {data, error} = await query;
        if (disposed) return;
        if (error) {
          setError('Notifications are not available yet.');
          return;
        }
        setError('');
        const cutoffMs = accountCreatedAt ? Date.parse(accountCreatedAt) : Number.NaN;
        const next = ((data || []) as PortalNotice[]).filter(
          (n) => Number.isNaN(cutoffMs) || Date.parse(n.created_at) >= cutoffMs,
        );
        const latestAnnouncement = first ? next.find(n => n.kind === 'announcement') : undefined;
        const popupBatch: PortalNotice[] = [];
        for (const n of next) {
          if (!seen.has(n.id) && !n.notification_reads?.length) {
            const isNew = !first || Date.parse(n.created_at) >= started;
            if (notificationDelivery(n.kind, role) === 'system') {
              if (isNew || n === latestAnnouncement) popupBatch.push(n);
              if (isNew) void systemNotice(n, role, userId);
            } else if (isNew && document.visibilityState === 'visible') {
              setToast(n);
            }
          }
          seen.add(n.id);
        }
        if (popupBatch.length) setAnnouncements(queue => [...queue, ...popupBatch.reverse()]);
        first = false;
        setItems(next);
      } catch {
        if (!disposed) setError('Unable to load notifications.');
      } finally {
        loading = false;
        if (pending && !disposed) {
          pending = false;
          void load();
        }
      }
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };
    refreshRef.current = schedule;
    const channel = c
      .channel('portal-notifications-' + userId)
      .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'portal_notifications'}, schedule)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'workspace_updates', filter: 'topic=eq.announcements'}, schedule)
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') void load();
      });
    void load();
    const interval = setInterval(() => void load(), 45000);
    const visible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', visible);
      void c.removeChannel(channel);
      refreshRef.current = () => {};
    };
  }, [role, userId, accountCreatedAt]);

  useEffect(() => {
    const modal = announcementDialog.current;
    if (!modal) return;
    if (announcement && !modal.open) modal.showModal();
    if (!announcement && modal.open) modal.close();
  }, [announcement]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  async function markRead(selected: PortalNotice[]) {
    const pending = selected.filter((n) => !n.notification_reads?.length);
    if (!pending.length) return;
    try {
      const c = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const {error} = await c
        .from('notification_reads')
        .upsert(
          pending.map((n) => ({notification_id: n.id, user_id: userId})),
          {onConflict: 'notification_id,user_id', ignoreDuplicates: true},
        );
      if (error) throw error;
      const ids = new Set(pending.map((n) => n.id));
      setItems((old) =>
        old.map((n) => (ids.has(n.id) ? {...n, notification_reads: [{read_at: new Date().toISOString()}]} : n)),
      );
    } catch {
      /* Keep notifications visible even if read-state sync fails. */
    }
  }

  async function enable() {
    if (typeof Notification === 'undefined') return;
    const value = await Notification.requestPermission();
    setPermission(value);
    if (value === 'granted' && 'serviceWorker' in navigator) {
      try {
        await navigator.serviceWorker.register('/notification-worker.js');
      } catch {
        /* Desktop notification fallback. */
      }
    }
  }

  function openPanel() {
    const unreadItems = items.filter((n) => !n.notification_reads?.length);
    setSessionUnread(new Set(unreadItems.map((n) => n.id)));
    dialog.current?.showModal();
    refreshRef.current();
    if (unreadItems.length) void markRead(unreadItems);
  }

  function openNotice(n: PortalNotice) {
    void markRead([n]);
    dialog.current?.close();
    const section = n.section;
    const allowed = navigation[role]?.some((x) => x[0] === section);
    router.push('/' + role + '/' + (allowed ? section : 'dashboard'));
  }

  function dismissAnnouncement() {
    if (!announcement) return;
    setAnnouncements(queue => queue.filter(n => n.id !== announcement.id));
    void markRead([announcement]);
  }

  const showControls = role !== 'admin' && ['default', 'denied', 'granted'].includes(permission);

  return (
    <>
      <button
        type="button"
        className="notification-trigger"
        title="Notifications"
        aria-label={'Notifications' + (unread ? ', ' + unread + ' unread' : '')}
        onClick={openPanel}
      >
        <Bell size={20} strokeWidth={1.8} />
        {unread > 0 && <span>{unread > 60 ? '60+' : unread}</span>}
      </button>

      <dialog
        ref={dialog}
        className="notification-dialog"
        aria-label="Notifications"
        onClose={() => setSessionUnread(new Set())}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="notification-panel">
          <header className="notification-header">
            <div>
              <h2>Notifications</h2>
              <p>{items.length ? `${items.length} recent` : 'No new notifications'}</p>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Close notifications"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </header>

          {showControls && (
            <div className="notification-controls">
              {permission === 'default' && (
                <button type="button" className="btn secondary" onClick={() => void enable()}>
                  Enable system announcements
                </button>
              )}
              {permission === 'denied' && <p>System notifications are blocked in browser settings.</p>}
              {permission === 'granted' && <p>System announcements enabled</p>}
            </div>
          )}

          {error && <p className="error">{error}</p>}

          <div className="notification-list">
            {items.length ? (
              items.map((n) => {
                const isNew = !n.notification_reads?.length || sessionUnread.has(n.id);
                return (
                  <button
                    type="button"
                    key={n.id}
                    className={'notification-item ' + (isNew ? 'notification-unread' : '')}
                    onClick={() => openNotice(n)}
                  >
                    <strong>{n.title}</strong>
                    <p>{n.body}</p>
                    <time dateTime={n.created_at}>
                      {new Date(n.created_at).toLocaleString('en-IN', {dateStyle: 'medium', timeStyle: 'short'})}
                    </time>
                  </button>
                );
              })
            ) : (
              <p className="empty">No notifications yet.</p>
            )}
          </div>
        </div>
      </dialog>

      <dialog
        ref={announcementDialog}
        className="announcement-popup"
        aria-labelledby={announcementTitleId}
        onCancel={event => {
          event.preventDefault();
          dismissAnnouncement();
        }}
      >
        {announcement && (
          <div className="announcement-popup-content">
            <header className="announcement-popup-header">
              <Megaphone size={24} aria-hidden="true" />
              <button type="button" className="icon-button" aria-label="Close announcement" onClick={dismissAnnouncement}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <h2 id={announcementTitleId}>{announcement.title}</h2>
            <p>{announcement.body}</p>
          </div>
        )}
      </dialog>

      {toast && typeof document !== 'undefined' &&
        createPortal(
          <div className="notification-toast" role="status">
            <div className="notification-toast-copy">
              <strong>{toast.title}</strong>
              <p>{toast.body}</p>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
            >
              <X size={16} />
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
