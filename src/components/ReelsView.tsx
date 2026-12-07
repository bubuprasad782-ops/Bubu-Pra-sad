import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Eye,
  Gift,
  Heart,
  MessageCircle,
  Music2,
  Send,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactNumber, formatRelativeTime } from '../lib/api';
import type { CommentItem, Post, User } from '../types';
import { ReelVideoPlayer, SafeAvatar } from './MediaImage';

interface ReelsViewProps {
  currentUser: User;
  onOpenProfile: (username: string) => void;
  onShareToChat: (post: Post) => void;
  onNotify: (msg: string) => void;
}

export function ReelsView({ currentUser, onOpenProfile, onShareToChat, onNotify }: ReelsViewProps) {
  const [reels, setReels] = useState<Post[]>([]);
  const [sort, setSort] = useState<'trending' | 'recent'>('trending');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [commentReel, setCommentReel] = useState<Post | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [analyticsReel, setAnalyticsReel] = useState<Post | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<Post[]>(`/api/reels?sort=${sort}`)
      .then((data) => {
        setReels(data);
        setActiveIndex(0);
      })
      .catch((err) => onNotify(err.message))
      .finally(() => setLoading(false));
  }, [sort, onNotify]);

  const activeReel = reels[activeIndex];

  const incrementView = async (id: number) => {
    try {
      const res = await apiFetch<{ views_count: number }>(`/api/posts/${id}/view`, { method: 'POST' });
      setReels((prev) => prev.map((r) => (r.id === id ? { ...r, views_count: res.views_count } : r)));
    } catch {
      // ignore view telemetry failure
    }
  };

  const toggleLike = async (reel: Post) => {
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number }>(`/api/posts/${reel.id}/like`, {
        method: 'POST',
      });
      setReels((prev) =>
        prev.map((r) => (r.id === reel.id ? { ...r, is_liked: res.liked, likes_count: res.likes_count } : r))
      );
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleSave = async (reel: Post) => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/posts/${reel.id}/save`, { method: 'POST' });
      setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, is_saved: res.saved } : r)));
      onNotify(res.saved ? 'Reel saved.' : 'Removed from saved.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleFollow = async (reel: Post) => {
    try {
      const res = await apiFetch<{ status: string }>(`/api/users/${reel.user_id}/follow`, { method: 'POST' });
      setReels((prev) =>
        prev.map((r) => (r.user_id === reel.user_id ? { ...r, is_following: res.status === 'accepted' } : r))
      );
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const openComments = async (reel: Post) => {
    setCommentReel(reel);
    const rows = await apiFetch<CommentItem[]>(`/api/posts/${reel.id}/comments`);
    setComments(rows);
  };

  const postComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentReel || !commentBody.trim()) return;
    const created = await apiFetch<CommentItem>(`/api/posts/${commentReel.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody.trim() }),
    });
    setComments((prev) => [...prev, created]);
    setReels((prev) =>
      prev.map((r) => (r.id === commentReel.id ? { ...r, comments_count: r.comments_count + 1 } : r))
    );
    setCommentBody('');
  };

  const sendGift = async (reel: Post) => {
    try {
      await apiFetch('/api/creator/gift', {
        method: 'POST',
        body: JSON.stringify({ recipientUserId: reel.user_id, giftName: 'Prism', amountCents: 499, postId: reel.id }),
      });
      onNotify(`Sent Prism Gift ($4.99) to @${reel.username}!`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[70vh]">
        <p className="text-sm text-zinc-500">Loading vertical Reels...</p>
      </div>
    );
  }

  if (!activeReel) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] text-center p-6">
        <p className="font-display text-lg font-bold">No Reels yet</p>
        <p className="text-sm text-zinc-500 mt-1">Upload the first 9:16 vertical Reel using the Create tab.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-2 md:py-4">
      {/* Sort Bar */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 mb-3">
        <button
          type="button"
          onClick={() => setSort('trending')}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            sort === 'trending'
              ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
              : 'text-zinc-500'
          }`}
        >
          Trending Reels
        </button>
        <button
          type="button"
          onClick={() => setSort('recent')}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            sort === 'recent'
              ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
              : 'text-zinc-500'
          }`}
        >
          Latest
        </button>
      </div>

      {/* Vertical 9:16 Stage + Desktop Prev/Next Controls */}
      <div className="flex items-center gap-4 w-full justify-center">
        <div className="relative w-full max-w-[400px] h-[74vh] md:h-[78vh] rounded-3xl overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800 shadow-2xl">
          <ReelVideoPlayer
            key={activeReel.id}
            mediaUrl={activeReel.media_url}
            caption={activeReel.caption}
            durationSec={activeReel.duration_sec}
            active={true}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            onDoubleTap={() => toggleLike(activeReel)}
            onViewTriggered={() => incrementView(activeReel.id)}
          />

          {/* Top Left View Counter */}
          <div className="absolute top-4 left-4 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-md text-white text-xs font-mono-num">
            <Eye className="w-3.5 h-3.5 text-violet-400" />
            <span>{formatCompactNumber(activeReel.views_count)} views</span>
          </div>

          {/* Right Vertical Action Rail */}
          <div className="absolute right-3 bottom-16 z-20 flex flex-col items-center gap-3.5 text-white">
            <button
              type="button"
              onClick={() => toggleLike(activeReel)}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/15">
                <Heart className={`w-5 h-5 ${activeReel.is_liked ? 'fill-violet-500 text-violet-500' : ''}`} />
              </span>
              <span className="text-[11px] font-mono-num font-semibold">
                {formatCompactNumber(activeReel.likes_count)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openComments(activeReel)}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/15">
                <MessageCircle className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-mono-num font-semibold">
                {formatCompactNumber(activeReel.comments_count)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onShareToChat(activeReel)}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/15">
                <Send className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-medium">Share</span>
            </button>

            <button
              type="button"
              onClick={() => toggleSave(activeReel)}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/15">
                <Bookmark className={`w-5 h-5 ${activeReel.is_saved ? 'fill-blue-400 text-blue-400' : ''}`} />
              </span>
            </button>

            {activeReel.user_id !== currentUser.id && (
              <button type="button" onClick={() => sendGift(activeReel)} className="flex flex-col items-center gap-1">
                <span className="w-11 h-11 rounded-full bg-gradient-to-tr from-violet-600 to-blue-600 flex items-center justify-center shadow-lg">
                  <Gift className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-semibold">Gift</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAnalyticsReel(activeReel)}
              aria-label="Creator video analytics"
              className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/15"
            >
              <BarChart3 className="w-5 h-5 text-blue-300" />
            </button>
          </div>

          {/* Bottom Creator Info & Caption */}
          <div className="absolute left-4 right-16 bottom-8 z-20 text-white space-y-2">
            <div className="flex items-center gap-2.5">
              <button type="button" onClick={() => onOpenProfile(activeReel.username)}>
                <SafeAvatar src={activeReel.avatar_url} name={activeReel.display_name} size="sm" />
              </button>
              <button
                type="button"
                onClick={() => onOpenProfile(activeReel.username)}
                className="font-semibold text-sm flex items-center gap-1 hover:underline"
              >
                <span>@{activeReel.username}</span>
                {activeReel.is_verified === 1 && <BadgeCheck className="w-4 h-4 text-blue-400" />}
              </button>
              {activeReel.user_id !== currentUser.id && (
                <button
                  type="button"
                  onClick={() => toggleFollow(activeReel)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-white/30 bg-white/10 backdrop-blur-md hover:bg-white/20"
                >
                  {activeReel.is_following ? 'Following' : 'Follow'}
                </button>
              )}
            </div>
            <p className="text-xs sm:text-sm text-zinc-100 leading-snug line-clamp-2">{activeReel.caption}</p>
            {activeReel.hashtags && <p className="text-xs text-violet-300 font-medium">{activeReel.hashtags}</p>}
            <div className="flex items-center gap-1.5 text-xs text-zinc-300">
              <Music2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{activeReel.audio_title || 'Original Audio'}</span>
            </div>
          </div>
        </div>

        {/* Vertical Stepper Buttons */}
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            aria-label="Previous Reel"
            className="w-11 h-11 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F1017] flex items-center justify-center disabled:opacity-30 hover:border-violet-500 transition-colors"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <span className="text-center text-xs font-mono-num text-zinc-500">
            {activeIndex + 1}/{reels.length}
          </span>
          <button
            type="button"
            disabled={activeIndex >= reels.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
            aria-label="Next Reel"
            className="w-11 h-11 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F1017] flex items-center justify-center disabled:opacity-30 hover:border-violet-500 transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Reel Comments Drawer */}
      {commentReel && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end md:items-center justify-center">
          <div className="w-full max-w-md bg-white dark:bg-[#0F1017] rounded-t-3xl md:rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 max-h-[75vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="font-display font-bold text-sm">Comments ({commentReel.comments_count})</h3>
              <button type="button" onClick={() => setCommentReel(null)} className="text-zinc-400 hover:text-zinc-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {comments.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">Be the first to comment on this Reel.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5 text-sm">
                    <SafeAvatar src={c.avatar_url} name={c.display_name} size="xs" />
                    <div>
                      <p>
                        <span className="font-semibold mr-1.5">{c.username}</span>
                        <span>{c.body}</span>
                      </p>
                      <span className="text-[11px] text-zinc-500">{formatRelativeTime(c.created_at)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={postComment} className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex gap-2">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none"
              />
              <button type="submit" className="px-4 h-10 rounded-xl bg-violet-600 text-white text-xs font-semibold">
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Creator Video Analytics Sheet */}
      {analyticsReel && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Reel Video Analytics</h3>
              <button type="button" onClick={() => setAnalyticsReel(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Total Plays</p>
                <p className="text-xl font-bold font-mono-num mt-1">{analyticsReel.views_count.toLocaleString()}</p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Engagement</p>
                <p className="text-xl font-bold font-mono-num text-violet-600 dark:text-violet-400 mt-1">
                  {analyticsReel.views_count > 0
                    ? `${(((analyticsReel.likes_count + analyticsReel.comments_count) / analyticsReel.views_count) * 100).toFixed(1)}%`
                    : '0.0%'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Likes</p>
                <p className="text-lg font-bold font-mono-num mt-1">{analyticsReel.likes_count}</p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-500">Est. Reel Bonus</p>
                <p className="text-lg font-bold font-mono-num text-blue-600 dark:text-blue-400 mt-1">
                  ${((analyticsReel.views_count / 1000) * 1.45).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
