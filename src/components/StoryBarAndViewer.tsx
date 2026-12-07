import React, { useEffect, useState } from 'react';
import { BookmarkPlus, ChevronLeft, ChevronRight, Plus, Radio, Send, X } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { LiveStream, StoryItem, User } from '../types';
import { SafeAvatar, SafeMedia } from './MediaImage';

interface StoryBarAndViewerProps {
  stories: StoryItem[];
  liveStreams: LiveStream[];
  currentUser: User;
  onAddStoryClick: () => void;
  onJoinLive: (stream: LiveStream) => void;
  onStoryUpdated: () => void;
  onNotify: (msg: string) => void;
}

export function StoryBarAndViewer({
  stories,
  liveStreams,
  currentUser,
  onAddStoryClick,
  onJoinLive,
  onStoryUpdated,
  onNotify,
}: StoryBarAndViewerProps) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [seenIds, setSeenIds] = useState<Set<number>>(new Set());
  const [replyText, setReplyText] = useState('');
  const [highlightName, setHighlightName] = useState('');
  const [showHighlightInput, setShowHighlightInput] = useState(false);

  // Group stories by user for the horizontal tray, keeping indices into flat array
  const groupedUsers: Array<{ userId: number; username: string; displayName: string; avatar: string; firstIndex: number; unseen: boolean }> = [];
  const seenUsers = new Set<number>();
  stories.forEach((s, idx) => {
    if (!seenUsers.has(s.user_id)) {
      seenUsers.add(s.user_id);
      groupedUsers.push({
        userId: s.user_id,
        username: s.username,
        displayName: s.display_name,
        avatar: s.avatar_url,
        firstIndex: idx,
        unseen: !seenIds.has(s.id),
      });
    }
  });

  const activeStory = viewerIndex !== null ? stories[viewerIndex] : null;

  useEffect(() => {
    if (viewerIndex === null || !activeStory) return;
    setSeenIds((prev) => new Set(prev).add(activeStory.id));
    const timer = setTimeout(() => {
      if (viewerIndex < stories.length - 1) {
        setViewerIndex(viewerIndex + 1);
      } else {
        setViewerIndex(null);
      }
    }, 6500);
    return () => clearTimeout(timer);
  }, [viewerIndex, activeStory, stories.length]);

  const sendReaction = async (emoji: string, text?: string) => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji, replyText: text || '' }),
      });
      setReplyText('');
      onNotify(text ? 'Story reply sent to messages.' : `Reacted ${emoji} to @${activeStory.username}'s story.`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const saveHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/highlight`, {
        method: 'POST',
        body: JSON.stringify({ title: highlightName || 'Featured' }),
      });
      setShowHighlightInput(false);
      setHighlightName('');
      onStoryUpdated();
      onNotify('Saved to your Profile Story Highlights.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <>
      <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-3 px-1">
        {/* Add Your Story */}
        <button
          type="button"
          onClick={onAddStoryClick}
          className="flex flex-col items-center gap-1.5 shrink-0 group min-w-[68px]"
        >
          <div className="relative">
            <SafeAvatar src={currentUser.avatar_url} name={currentUser.display_name} size="lg" />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-gradient-to-tr from-violet-600 to-blue-600 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#07070B] group-hover:scale-105 transition-transform">
              <Plus className="w-3.5 h-3.5" />
            </span>
          </div>
          <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-[72px]">Your story</span>
        </button>

        {/* Active Live Streams */}
        {liveStreams.map((stream) => (
          <button
            key={`live-${stream.streamId}`}
            type="button"
            onClick={() => onJoinLive(stream)}
            className="flex flex-col items-center gap-1.5 shrink-0 min-w-[68px]"
          >
            <div className="relative p-[2px] rounded-full bg-gradient-to-tr from-rose-600 via-violet-600 to-blue-600">
              <SafeAvatar src={stream.hostAvatar} name={stream.hostUsername} size="lg" />
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold tracking-wider flex items-center gap-0.5 ring-2 ring-white dark:ring-[#07070B]">
                <Radio className="w-2.5 h-2.5" />
                LIVE
              </span>
            </div>
            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate max-w-[72px]">
              {stream.hostUsername}
            </span>
          </button>
        ))}

        {/* 24h Stories */}
        {groupedUsers.map((g) => (
          <button
            key={g.userId}
            type="button"
            onClick={() => setViewerIndex(g.firstIndex)}
            className="flex flex-col items-center gap-1.5 shrink-0 min-w-[68px] group"
          >
            <div className="transition-transform group-hover:scale-[1.03]">
              <SafeAvatar src={g.avatar} name={g.displayName} size="lg" ring={g.unseen ? 'unseen' : 'seen'} />
            </div>
            <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate max-w-[72px]">{g.username}</span>
          </button>
        ))}
      </div>

      {/* Fullscreen Story Viewer Modal */}
      {viewerIndex !== null && activeStory && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-0 md:p-6">
          <div className="relative w-full max-w-[430px] h-full md:h-[85vh] md:rounded-3xl overflow-hidden bg-zinc-950 border border-white/10 flex flex-col">
            {/* Progress bars */}
            <div className="absolute top-3 left-3 right-3 z-30 flex gap-1.5">
              {stories.map((s, idx) => (
                <div key={s.id} className="flex-1 h-0.5 bg-white/25 rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-white transition-all duration-300 ${
                      idx < viewerIndex ? 'w-full' : idx === viewerIndex ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div className="absolute top-6 left-3 right-3 z-30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SafeAvatar src={activeStory.avatar_url} name={activeStory.display_name} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-white leading-tight">{activeStory.username}</p>
                  <p className="text-[11px] text-zinc-300">
                    {formatRelativeTime(activeStory.created_at)} · Expires in 24h
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {activeStory.user_id === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => setShowHighlightInput((v) => !v)}
                    aria-label="Save to Story Highlight"
                    className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerIndex(null)}
                  aria-label="Close Story"
                  className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Highlight inline form */}
            {showHighlightInput && (
              <form
                onSubmit={saveHighlight}
                className="absolute top-20 left-4 right-4 z-40 p-3 rounded-2xl bg-zinc-900/95 border border-white/15 flex gap-2"
              >
                <input
                  type="text"
                  value={highlightName}
                  onChange={(e) => setHighlightName(e.target.value)}
                  placeholder="Highlight title (e.g. Tokyo)"
                  className="flex-1 bg-zinc-800 text-white text-xs px-3 py-2 rounded-lg focus:outline-none"
                />
                <button type="submit" className="px-3 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">
                  Save
                </button>
              </form>
            )}

            {/* Story Media */}
            <div className="relative flex-1 bg-black">
              <SafeMedia
                src={activeStory.media_url}
                alt={activeStory.caption || activeStory.username}
                isVideo={activeStory.media_type === 'video'}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/50" />

              {/* Tap Left / Right Zones */}
              <button
                type="button"
                aria-label="Previous story"
                onClick={() => setViewerIndex((i) => (i && i > 0 ? i - 1 : 0))}
                className="absolute inset-y-16 left-0 w-1/3 z-20 flex items-center justify-start pl-2 opacity-0 hover:opacity-100 transition-opacity"
              >
                <span className="w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center">
                  <ChevronLeft className="w-5 h-5" />
                </span>
              </button>
              <button
                type="button"
                aria-label="Next story"
                onClick={() => setViewerIndex((i) => (i !== null && i < stories.length - 1 ? i + 1 : null))}
                className="absolute inset-y-16 right-0 w-1/3 z-20 flex items-center justify-end pr-2 opacity-0 hover:opacity-100 transition-opacity"
              >
                <span className="w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center">
                  <ChevronRight className="w-5 h-5" />
                </span>
              </button>

              {activeStory.caption && (
                <div className="absolute bottom-24 left-4 right-4 z-20 text-white text-sm leading-snug drop-shadow">
                  {activeStory.caption}
                </div>
              )}
            </div>

            {/* Footer Reaction & Reply */}
            <div className="relative z-30 p-3 bg-zinc-950/90 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-around">
                {['❤️', '🔥', '👏', '✨', '😮'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => sendReaction(em)}
                    className="w-10 h-10 rounded-full hover:bg-white/10 text-xl flex items-center justify-center transition-transform active:scale-125"
                  >
                    {em}
                  </button>
                ))}
              </div>
              {activeStory.user_id !== currentUser.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (replyText.trim()) sendReaction('💬', replyText);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to ${activeStory.username}...`}
                    className="flex-1 h-10 px-4 rounded-full bg-white/10 border border-white/15 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    aria-label="Send story reply"
                    className="w-10 h-10 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 text-white flex items-center justify-center shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
