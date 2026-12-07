import React, { useEffect, useState } from 'react';
import { BadgeCheck, Film, Hash, Heart, Search, X } from 'lucide-react';
import { apiFetch, formatCompactNumber } from '../lib/api';
import type { Post, User } from '../types';
import { SafeAvatar, SafeMedia } from './MediaImage';

interface ExploreViewProps {
  currentUser: User;
  onOpenProfile: (username: string) => void;
  onNotify: (msg: string) => void;
}

interface ExploreData {
  users: Array<User & { followers_count: number; is_following: number; is_requested: number }>;
  posts: Post[];
  hashtags: Array<{ tag: string; count: number }>;
}

export function ExploreView({ onOpenProfile, onNotify }: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<ExploreData>({ users: [], posts: [], hashtags: [] });
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      apiFetch<ExploreData>(`/api/explore?q=${encodeURIComponent(query)}`)
        .then(setData)
        .catch((err) => onNotify(err.message))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [query, onNotify]);

  const toggleFollow = async (userId: number) => {
    try {
      const res = await apiFetch<{ status: string; followers_count: number }>(`/api/users/${userId}/follow`, {
        method: 'POST',
      });
      setData((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId
            ? {
                ...u,
                followers_count: res.followers_count,
                is_following: res.status === 'accepted' ? 1 : 0,
                is_requested: res.status === 'pending' ? 1 : 0,
              }
            : u
        ),
      }));
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search creators, #hashtags, or locations..."
          className="w-full h-11 pl-11 pr-10 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F1017] text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Trending Hashtags */}
      {data.hashtags.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-display text-sm font-bold">Trending Hashtags</h2>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {data.hashtags.map((h) => (
              <button
                key={h.tag}
                type="button"
                onClick={() => setQuery(h.tag)}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F1017] hover:border-violet-500 text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Hash className="w-3.5 h-3.5 text-violet-500" />
                <span>{h.tag.slice(1)}</span>
                <span className="text-zinc-400 font-mono-num">· {h.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Suggested & Matching Accounts */}
      {data.users.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-sm font-bold">
            {query ? 'Matching Accounts' : 'Suggested Creators'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.users.map((u) => (
              <div
                key={u.id}
                className="p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#0F1017] flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(u.username)}
                  className="flex items-center gap-3 min-w-0 text-left"
                >
                  <SafeAvatar src={u.avatar_url} name={u.display_name} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-semibold truncate">{u.username}</span>
                      {u.is_verified === 1 && <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />}
                    </div>
                    <p className="text-xs text-zinc-500 truncate">{u.display_name}</p>
                    <p className="text-[11px] text-zinc-400 font-mono-num">
                      {formatCompactNumber(u.followers_count)} followers
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => toggleFollow(u.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                    u.is_following
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      : u.is_requested
                        ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                        : 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                  }`}
                >
                  {u.is_following ? 'Following' : u.is_requested ? 'Requested' : 'Follow'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Discover Photo & Video Grid */}
      <div className="space-y-3">
        <h2 className="font-display text-sm font-bold">Discover Visuals</h2>
        {loading ? (
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="aspect-square bg-zinc-200 dark:bg-zinc-800/70 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : data.posts.length === 0 ? (
          <p className="text-sm text-zinc-500 py-8 text-center">No matching posts found.</p>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
            {data.posts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPost(p)}
                className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 group"
              >
                <SafeMedia src={p.thumbnail_url || p.media_url} alt={p.caption} />
                {(p.type === 'reel' || p.type === 'video') && (
                  <span className="absolute top-2 right-2 w-6 h-6 rounded-md bg-black/60 text-white flex items-center justify-center">
                    <Film className="w-3.5 h-3.5" />
                  </span>
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 text-white text-xs font-mono-num font-semibold">
                  <span className="flex items-center gap-1">
                    <Heart className="w-4 h-4 fill-white" />
                    {formatCompactNumber(p.likes_count)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick Post Detail Lightbox */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setSelectedPost(null);
                  onOpenProfile(selectedPost.username);
                }}
                className="flex items-center gap-2.5"
              >
                <SafeAvatar src={selectedPost.avatar_url} name={selectedPost.display_name} size="sm" />
                <span className="text-sm font-semibold">@{selectedPost.username}</span>
              </button>
              <button type="button" onClick={() => setSelectedPost(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <div className="aspect-[4/3] bg-black">
              <SafeMedia
                src={selectedPost.media_url}
                alt={selectedPost.caption}
                isVideo={selectedPost.type === 'video' || selectedPost.type === 'reel'}
              />
            </div>
            <div className="p-4 space-y-1.5">
              <p className="text-sm">{selectedPost.caption}</p>
              {selectedPost.hashtags && (
                <p className="text-xs text-violet-600 dark:text-violet-400">{selectedPost.hashtags}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
