import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Gift, Heart, MessageCircle, Sparkles, UserPlus } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { NotificationItem } from '../types';
import { SafeAvatar } from './MediaImage';

interface NotificationsViewProps {
  onOpenProfile: (username: string) => void;
  onAllRead: () => void;
  onNotify: (msg: string) => void;
}

export function NotificationsView({ onOpenProfile, onAllRead, onNotify }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<NotificationItem[]>('/api/notifications');
      setItems(rows);
      await apiFetch('/api/notifications/read', { method: 'POST' });
      onAllRead();
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const respondFollowRequest = async (notif: NotificationItem, action: 'accept' | 'decline') => {
    if (!notif.actor_id) return;
    try {
      await apiFetch(`/api/follow-requests/${notif.actor_id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setItems((prev) => prev.filter((i) => i.id !== notif.id));
      onNotify(action === 'accept' ? 'Follow request approved.' : 'Follow request declined.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const renderIcon = (type: string) => {
    if (type === 'like') return <Heart className="w-4 h-4 text-violet-500" />;
    if (type === 'comment' || type === 'mention') return <MessageCircle className="w-4 h-4 text-blue-500" />;
    if (type === 'follow' || type === 'follow_request') return <UserPlus className="w-4 h-4 text-indigo-500" />;
    if (type === 'gift') return <Gift className="w-4 h-4 text-violet-500" />;
    if (type === 'creator') return <Sparkles className="w-4 h-4 text-blue-500" />;
    return <Bell className="w-4 h-4 text-zinc-400" />;
  };

  return (
    <div className="bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
        <h1 className="font-display text-lg font-bold">Notifications</h1>
        <span className="text-xs text-zinc-500 flex items-center gap-1">
          <CheckCheck className="w-4 h-4 text-blue-500" />
          <span>Caught up</span>
        </span>
      </div>

      {loading ? (
        <p className="p-8 text-center text-sm text-zinc-500">Loading activity...</p>
      ) : items.length === 0 ? (
        <p className="p-12 text-center text-sm text-zinc-500">No notifications yet.</p>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
          {items.map((n) => (
            <div key={n.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {n.actor_avatar ? (
                  <button
                    type="button"
                    onClick={() => n.actor_username && onOpenProfile(n.actor_username)}
                    className="shrink-0"
                  >
                    <SafeAvatar src={n.actor_avatar} name={n.actor_name || 'VYGRAM'} size="sm" />
                  </button>
                ) : (
                  <div className="w-9 h-9 rounded-full bg-violet-600/10 flex items-center justify-center shrink-0">
                    {renderIcon(n.type)}
                  </div>
                )}

                <div className="min-w-0 text-sm">
                  <p className="leading-snug">
                    {n.actor_username && (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(n.actor_username!)}
                        className="font-semibold mr-1.5 hover:underline"
                      >
                        @{n.actor_username}
                      </button>
                    )}
                    <span className="text-zinc-700 dark:text-zinc-300">{n.body}</span>
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">{formatRelativeTime(n.created_at)}</p>
                </div>
              </div>

              {n.type === 'follow_request' && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => respondFollowRequest(n, 'accept')}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => respondFollowRequest(n, 'decline')}
                    className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-medium"
                  >
                    Decline
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
