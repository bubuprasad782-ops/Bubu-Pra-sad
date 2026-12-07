import React, { useState } from 'react';
import { Film, Image as ImageIcon, Radio, Sparkles, Upload, X } from 'lucide-react';
import { apiFetch, uploadMedia } from '../lib/api';
import type { Post, StoryItem } from '../types';

interface CreateModalProps {
  initialMode?: 'post' | 'reel' | 'story' | 'live';
  onClose: () => void;
  onPostCreated: (post: Post) => void;
  onStoryCreated: (story: StoryItem) => void;
  onStartLive: (title: string) => void;
  onNotify: (msg: string) => void;
}

const STUDIO_PRESETS = [
  { label: 'Shibuya Rain', url: '/src/assets/images/post_tokyo_rain_1796619237578.jpg' },
  { label: 'Concrete Loft', url: '/src/assets/images/post_brutalist_studio_1796619238195.jpg' },
  { label: 'Alpine Blue Hour', url: '/src/assets/images/reel_alpine_dawn_1796619238900.jpg' },
];

export function CreateModal({
  initialMode = 'post',
  onClose,
  onPostCreated,
  onStoryCreated,
  onStartLive,
  onNotify,
}: CreateModalProps) {
  const [mode, setMode] = useState<'post' | 'reel' | 'story' | 'live'>(initialMode);
  const [mediaUrl, setMediaUrl] = useState(STUDIO_PRESETS[0].url);
  const [isVideoFile, setIsVideoFile] = useState(false);
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('#vygram #shareyourworld');
  const [location, setLocation] = useState('');
  const [audioTitle, setAudioTitle] = useState('Original Studio Audio');
  const [highlightTitle, setHighlightTitle] = useState('');
  const [liveTitle, setLiveTitle] = useState('Studio Live Session');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadMedia(file);
      setMediaUrl(res.url);
      setIsVideoFile(file.type.startsWith('video/'));
      onNotify('Media uploaded to VYGRAM storage.');
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'live') {
      onStartLive(liveTitle);
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'story') {
        const story = await apiFetch<StoryItem>('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            mediaUrl,
            mediaType: isVideoFile ? 'video' : 'photo',
            caption,
            highlightTitle,
          }),
        });
        onStoryCreated(story);
        onNotify('24-hour Story published!');
        onClose();
      } else {
        const type = mode === 'reel' ? 'reel' : isVideoFile ? 'video' : 'photo';
        const post = await apiFetch<Post>('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            type,
            mediaUrl,
            thumbnailUrl: mediaUrl,
            caption,
            hashtags,
            location,
            audioTitle,
            durationSec: mode === 'reel' ? 22 : 0,
          }),
        });
        onPostCreated(post);
        onNotify(mode === 'reel' ? 'Reel published to VYGRAM Reels!' : 'Post published to your feed!');
        onClose();
      }
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 md:p-6 space-y-5 my-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Create on VYGRAM</h2>
          <button type="button" onClick={onClose} className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          {[
            { id: 'post', label: 'Post', icon: ImageIcon },
            { id: 'reel', label: 'Reel', icon: Film },
            { id: 'story', label: 'Story', icon: Sparkles },
            { id: 'live', label: 'Go Live', icon: Radio },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id as any)}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === tab.id
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'live' ? (
            <div className="space-y-3 py-2">
              <div className="p-4 rounded-xl bg-gradient-to-br from-violet-950/50 to-blue-950/50 border border-violet-500/30 text-sm">
                <p className="font-semibold text-white">Real-Time WebSocket Live Broadcast</p>
                <p className="text-xs text-zinc-300 mt-1">
                  Your followers will see your Live badge in the Story tray and can join with live viewer chat.
                </p>
              </div>
              <input
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Live broadcast title"
                className="w-full h-11 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
          ) : (
            <>
              {/* Device Upload + Preview */}
              <div className="space-y-2.5">
                <label className="flex items-center justify-center gap-2 w-full h-12 rounded-xl border border-dashed border-violet-500/50 bg-violet-500/5 hover:bg-violet-500/10 cursor-pointer text-xs font-semibold text-violet-600 dark:text-violet-400 transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>{uploading ? 'Uploading media...' : 'Upload photo or video from device'}</span>
                  <input type="file" accept="image/*,video/*" onChange={handleFileChange} className="hidden" />
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-500 shrink-0">Or studio sample:</span>
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                    {STUDIO_PRESETS.map((p) => (
                      <button
                        key={p.url}
                        type="button"
                        onClick={() => {
                          setMediaUrl(p.url);
                          setIsVideoFile(false);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border shrink-0 ${
                          mediaUrl === p.url
                            ? 'border-violet-500 text-violet-600 dark:text-violet-400 bg-violet-500/10'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="aspect-[16/9] rounded-xl overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800">
                  {isVideoFile ? (
                    <video src={mediaUrl} controls className="w-full h-full object-cover" />
                  ) : (
                    <img src={mediaUrl} alt="Preview" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  )}
                </div>
              </div>

              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={mode === 'story' ? 'Story overlay caption...' : 'Write a caption...'}
                className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-violet-600"
              />

              {mode === 'story' ? (
                <input
                  type="text"
                  value={highlightTitle}
                  onChange={(e) => setHighlightTitle(e.target.value)}
                  placeholder="Optional Story Highlight album (e.g. Travels)"
                  className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none"
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#hashtags"
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Location (optional)"
                    className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
                  />
                  {mode === 'reel' && (
                    <input
                      type="text"
                      value={audioTitle}
                      onChange={(e) => setAudioTitle(e.target.value)}
                      placeholder="Audio track title"
                      className="sm:col-span-2 w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none"
                    />
                  )}
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={uploading || submitting}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white font-semibold text-sm disabled:opacity-50"
          >
            {submitting
              ? 'Publishing...'
              : mode === 'live'
                ? 'Start Live Broadcast'
                : mode === 'story'
                  ? 'Publish 24h Story'
                  : mode === 'reel'
                    ? 'Publish Reel'
                    : 'Share Post'}
          </button>
        </form>
      </div>
    </div>
  );
}
