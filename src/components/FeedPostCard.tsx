import React, { useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Flag,
  Gift,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Send,
  ShieldBan,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatCompactNumber, formatRelativeTime } from '../lib/api';
import type { CommentItem, Post, User } from '../types';
import { SafeAvatar, SafeMedia } from './MediaImage';

interface FeedPostCardProps {
  post: Post;
  currentUser: User;
  onOpenProfile: (username: string) => void;
  onPostMutated: (postId: number, patch: Partial<Post>) => void;
  onPostDeleted: (postId: number) => void;
  onShareToChat: (post: Post) => void;
  onNotify: (msg: string) => void;
}

export function FeedPostCard({
  post,
  currentUser,
  onOpenProfile,
  onPostMutated,
  onPostDeleted,
  onShareToChat,
  onNotify,
}: FeedPostCardProps) {
  const [heartBurst, setHeartBurst] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showGiftModal, setShowGiftModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const isLiked = Boolean(post.is_liked);
  const isSaved = Boolean(post.is_saved);
  const isFollowing = Boolean(post.is_following);

  const toggleLike = async (forceLike = false) => {
    if (forceLike && isLiked) {
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 600);
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number }>(`/api/posts/${post.id}/like`, {
        method: 'POST',
      });
      onPostMutated(post.id, { is_liked: res.liked, likes_count: res.likes_count });
      if (res.liked) {
        setHeartBurst(true);
        setTimeout(() => setHeartBurst(false), 600);
      }
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleSave = async () => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/posts/${post.id}/save`, { method: 'POST' });
      onPostMutated(post.id, { is_saved: res.saved });
      onNotify(res.saved ? 'Saved to your collection.' : 'Removed from saved.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleFollow = async () => {
    try {
      const res = await apiFetch<{ status: string }>(`/api/users/${post.user_id}/follow`, { method: 'POST' });
      onPostMutated(post.id, { is_following: res.status === 'accepted' });
      onNotify(
        res.status === 'accepted'
          ? `Following @${post.username}`
          : res.status === 'pending'
            ? `Follow request sent to @${post.username}`
            : `Unfollowed @${post.username}`
      );
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const loadComments = async () => {
    if (showComments) {
      setShowComments(false);
      return;
    }
    setShowComments(true);
    setLoadingComments(true);
    try {
      const rows = await apiFetch<CommentItem[]>(`/api/posts/${post.id}/comments`);
      setComments(rows);
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setLoadingComments(false);
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    try {
      const created = await apiFetch<CommentItem>(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          body: replyTo ? `@${replyTo.username} ${commentText.trim()}` : commentText.trim(),
          parentId: replyTo?.id || null,
        }),
      });
      setComments((prev) => [...prev, created]);
      onPostMutated(post.id, { comments_count: post.comments_count + 1 });
      setCommentText('');
      setReplyTo(null);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const sendGift = async (giftName: string, amountCents: number) => {
    try {
      await apiFetch('/api/creator/gift', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: post.user_id,
          giftName,
          amountCents,
          postId: post.id,
        }),
      });
      setShowGiftModal(false);
      onNotify(`Sent ${giftName} Gift to @${post.username}!`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: post.id, reason: reportReason }),
      });
      setShowReportModal(false);
      setReportReason('');
      onNotify('Report submitted to VYGRAM Trust & Safety.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleBlock = async () => {
    try {
      await apiFetch(`/api/users/${post.user_id}/block`, { method: 'POST' });
      setShowMenu(false);
      onPostDeleted(post.id);
      onNotify(`Blocked @${post.username}.`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleDelete = async () => {
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      setShowMenu(false);
      onPostDeleted(post.id);
      onNotify('Post deleted.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const topComments = comments.filter((c) => !c.parent_id);
  const repliesByParent = new Map<number, CommentItem[]>();
  comments
    .filter((c) => c.parent_id)
    .forEach((c) => {
      const list = repliesByParent.get(c.parent_id!) || [];
      list.push(c);
      repliesByParent.set(c.parent_id!, list);
    });

  return (
    <article className="bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={() => onOpenProfile(post.username)} className="shrink-0">
            <SafeAvatar src={post.avatar_url} name={post.display_name} size="sm" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenProfile(post.username)}
                className="text-sm font-semibold hover:underline truncate"
              >
                {post.username}
              </button>
              {post.is_verified === 1 && <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />}
              <span className="text-xs text-zinc-400">·</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                {formatRelativeTime(post.created_at)}
              </span>
            </div>
            {post.location && (
              <div className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{post.location}</span>
              </div>
            )}
          </div>
        </div>

        <div className="relative flex items-center gap-2 shrink-0">
          {post.user_id !== currentUser.id && (
            <button
              type="button"
              onClick={toggleFollow}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                isFollowing
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  : 'text-violet-600 dark:text-violet-400 hover:bg-violet-500/10'
              }`}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMenu((m) => !m)}
            aria-label="Post options"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {showMenu && (
            <div className="absolute right-0 top-10 z-30 w-48 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl text-sm">
              {(post.user_id === currentUser.id || currentUser.role === 'admin') && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete post</span>
                </button>
              )}
              {post.user_id !== currentUser.id && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setShowReportModal(true);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                  >
                    <Flag className="w-4 h-4 text-amber-500" />
                    <span>Report post</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                  >
                    <ShieldBan className="w-4 h-4" />
                    <span>Block @{post.username}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media Canvas */}
      <div className="relative aspect-[4/3] bg-zinc-950 overflow-hidden">
        <SafeMedia
          src={post.media_url}
          alt={post.caption || `Post by ${post.username}`}
          isVideo={post.type === 'video' || post.type === 'reel'}
          onDoubleClick={() => toggleLike(true)}
        />
        {heartBurst && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Heart className="w-20 h-20 text-white fill-violet-500 drop-shadow-2xl animate-ping" />
          </div>
        )}
      </div>

      {/* Action Bar */}
      <div className="px-4 pt-3 pb-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleLike(false)}
              aria-label="Like post"
              className={`min-w-[40px] h-10 px-2 rounded-lg flex items-center gap-1.5 transition-colors ${
                isLiked ? 'text-violet-600 dark:text-violet-400' : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-violet-600 dark:fill-violet-400' : ''}`} />
              <span className="text-xs font-semibold font-mono-num">{formatCompactNumber(post.likes_count)}</span>
            </button>

            <button
              type="button"
              onClick={loadComments}
              aria-label="Comment on post"
              className="min-w-[40px] h-10 px-2 rounded-lg flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span className="text-xs font-semibold font-mono-num">{formatCompactNumber(post.comments_count)}</span>
            </button>

            <button
              type="button"
              onClick={() => onShareToChat(post)}
              aria-label="Share post"
              className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <Send className="w-5 h-5" />
            </button>

            {post.user_id !== currentUser.id && (
              <button
                type="button"
                onClick={() => setShowGiftModal(true)}
                aria-label="Send Digital Gift"
                className="h-10 px-2.5 rounded-lg flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 transition-colors"
              >
                <Gift className="w-4 h-4" />
                <span className="hidden sm:inline">Gift</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={toggleSave}
            aria-label="Save post"
            className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${
              isSaved ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-blue-600 dark:fill-blue-400' : ''}`} />
          </button>
        </div>

        {/* Caption & Unboxed Metadata */}
        <div className="space-y-1">
          <p className="text-sm leading-relaxed">
            <button
              type="button"
              onClick={() => onOpenProfile(post.username)}
              className="font-semibold mr-2 hover:underline"
            >
              {post.username}
            </button>
            <span className="text-zinc-800 dark:text-zinc-200">{post.caption}</span>
          </p>
          {post.hashtags && (
            <p className="text-xs text-violet-600 dark:text-violet-400 font-medium">{post.hashtags}</p>
          )}
        </div>

        {/* Comments & Nested Replies */}
        {showComments && (
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/80 space-y-3">
            {loadingComments ? (
              <p className="text-xs text-zinc-500">Loading comments...</p>
            ) : topComments.length === 0 ? (
              <p className="text-xs text-zinc-500">No comments yet. Start the conversation.</p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {topComments.map((c) => (
                  <div key={c.id} className="space-y-1.5">
                    <div className="flex items-start gap-2.5 text-sm">
                      <SafeAvatar src={c.avatar_url} name={c.display_name} size="xs" />
                      <div className="flex-1 min-w-0">
                        <p className="leading-snug">
                          <span className="font-semibold mr-1.5">{c.username}</span>
                          <span className="text-zinc-700 dark:text-zinc-300">{c.body}</span>
                        </p>
                        <div className="flex items-center gap-3 mt-0.5 text-[11px] text-zinc-500">
                          <span>{formatRelativeTime(c.created_at)}</span>
                          <button
                            type="button"
                            onClick={() => setReplyTo(c)}
                            className="font-medium hover:text-violet-600 dark:hover:text-violet-400"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    </div>

                    {(repliesByParent.get(c.id) || []).map((rep) => (
                      <div key={rep.id} className="flex items-start gap-2 ml-8 pl-3 border-l border-zinc-200 dark:border-zinc-800 text-xs">
                        <SafeAvatar src={rep.avatar_url} name={rep.display_name} size="xs" />
                        <div>
                          <p className="leading-snug">
                            <span className="font-semibold mr-1.5">{rep.username}</span>
                            <span className="text-zinc-700 dark:text-zinc-300">{rep.body}</span>
                          </p>
                          <span className="text-[11px] text-zinc-500">{formatRelativeTime(rep.created_at)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={submitComment} className="flex items-center gap-2">
              {replyTo && (
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-[11px] text-violet-600 dark:text-violet-400 shrink-0 hover:underline"
                >
                  @{replyTo.username} ×
                </button>
              )}
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={replyTo ? `Reply to @${replyTo.username}...` : 'Add a comment...'}
                className="flex-1 h-9 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-violet-600"
              />
              <button
                type="submit"
                className="px-3 h-9 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0"
              >
                Post
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Digital Gift Modal */}
      {showGiftModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Send Digital Gift to @{post.username}</h3>
              <button type="button" onClick={() => setShowGiftModal(false)} className="text-zinc-400 hover:text-zinc-600">
                ×
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Support original visual storytelling. 100% of gift value is recorded in the creator wallet.
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { name: 'Starlight', cents: 199 },
                { name: 'Prism', cents: 499 },
                { name: 'Aura', cents: 999 },
              ].map((g) => (
                <button
                  key={g.name}
                  type="button"
                  onClick={() => sendGift(g.name, g.cents)}
                  className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-violet-500 flex flex-col items-center gap-1 transition-colors"
                >
                  <Gift className="w-5 h-5 text-violet-500" />
                  <span className="text-xs font-semibold">{g.name}</span>
                  <span className="text-xs font-mono-num text-blue-600 dark:text-blue-400">
                    ${(g.cents / 100).toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleReport}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
          >
            <h3 className="font-display font-bold text-base">Report Content</h3>
            <textarea
              required
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the safety, spam, or originality issue..."
              className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-zinc-100 dark:bg-zinc-800"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
