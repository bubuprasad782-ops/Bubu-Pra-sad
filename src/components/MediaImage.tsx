import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, Camera } from 'lucide-react';

interface SafeAvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: 'none' | 'unseen' | 'seen';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<SafeAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-20 h-20 md:w-24 md:h-24 text-2xl',
};

export function SafeAvatar({ src, name, size = 'sm', ring = 'none', className = '' }: SafeAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'V';

  const ringWrapper =
    ring === 'unseen'
      ? 'p-[2px] rounded-full bg-gradient-to-tr from-violet-600 via-indigo-500 to-blue-500'
      : ring === 'seen'
        ? 'p-[2px] rounded-full bg-zinc-300 dark:bg-zinc-700'
        : '';

  return (
    <div className={`inline-flex shrink-0 ${ringWrapper} ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden bg-gradient-to-br from-violet-900 to-blue-900 text-white font-semibold flex items-center justify-center ${
          ring !== 'none' ? 'ring-2 ring-white dark:ring-[#07070B]' : 'border border-zinc-200 dark:border-zinc-800'
        }`}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
    </div>
  );
}

interface SafeMediaProps {
  src: string;
  alt: string;
  isVideo?: boolean;
  className?: string;
  onDoubleClick?: () => void;
}

export function SafeMedia({ src, alt, isVideo, className = '', onDoubleClick }: SafeMediaProps) {
  const [failed, setFailed] = useState(false);
  const looksLikeVideo = isVideo || /\.(mp4|webm|mov)(\?|$)/i.test(src);

  if (failed || !src) {
    return (
      <div
        onDoubleClick={onDoubleClick}
        className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-violet-950/60 to-blue-950/60 text-zinc-300 p-6 text-center ${className}`}
      >
        <Camera className="w-8 h-8 mb-2 text-violet-400" />
        <p className="text-xs font-medium text-zinc-300 max-w-xs line-clamp-2">{alt}</p>
      </div>
    );
  }

  if (looksLikeVideo) {
    return (
      <video
        src={src}
        controls
        playsInline
        loop
        onDoubleClick={onDoubleClick}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover bg-black ${className}`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onDoubleClick={onDoubleClick}
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

interface ReelVideoPlayerProps {
  mediaUrl: string;
  caption: string;
  durationSec: number;
  active: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onDoubleTap: () => void;
  onViewTriggered?: () => void;
}

export function ReelVideoPlayer({
  mediaUrl,
  caption,
  durationSec,
  active,
  muted,
  onToggleMute,
  onDoubleTap,
  onViewTriggered,
}: ReelVideoPlayerProps) {
  const isRealVideo = /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const viewedRef = useRef(false);

  useEffect(() => {
    if (active && !viewedRef.current) {
      viewedRef.current = true;
      onViewTriggered?.();
    }
  }, [active, onViewTriggered]);

  useEffect(() => {
    if (isRealVideo && videoRef.current) {
      videoRef.current.muted = muted;
      if (active && playing) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
    }
  }, [active, playing, muted, isRealVideo]);

  // Kinetic progress timer for editorial motion reels
  useEffect(() => {
    if (isRealVideo || !active || !playing) return;
    const total = Math.max(durationSec || 18, 8);
    const interval = setInterval(() => {
      setProgress((prev) => (prev + 0.25 >= total ? 0 : prev + 0.25));
    }, 250);
    return () => clearInterval(interval);
  }, [isRealVideo, active, playing, durationSec]);

  const totalSec = Math.max(durationSec || 18, 8);
  const pct = isRealVideo
    ? videoRef.current?.duration
      ? (progress / videoRef.current.duration) * 100
      : 0
    : Math.min(100, (progress / totalSec) * 100);

  const togglePlay = () => {
    setPlaying((p) => !p);
  };

  return (
    <div className="relative w-full h-full bg-black overflow-hidden select-none" onDoubleClick={onDoubleTap}>
      {isRealVideo ? (
        <video
          ref={videoRef}
          src={mediaUrl}
          playsInline
          loop
          muted={muted}
          onTimeUpdate={() => {
            if (videoRef.current) setProgress(videoRef.current.currentTime);
          }}
          onClick={togglePlay}
          className="w-full h-full object-cover"
        />
      ) : !imgFailed ? (
        <img
          src={mediaUrl}
          alt={caption}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          onClick={togglePlay}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            active && playing ? 'animate-kinetic-pan' : ''
          }`}
        />
      ) : (
        <div
          onClick={togglePlay}
          className="w-full h-full bg-gradient-to-b from-violet-950 via-zinc-950 to-blue-950 flex items-center justify-center p-8 text-center text-white"
        >
          <p className="text-sm text-zinc-300">{caption}</p>
        </div>
      )}

      {/* Contrast Scrim */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35" />

      {/* Center Play Indicator when paused */}
      {!playing && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play Reel"
          className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/20 transition-transform active:scale-95"
        >
          <Play className="w-7 h-7 fill-white ml-0.5" />
        </button>
      )}

      {/* Top Playback Controls */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={playing ? 'Pause' : 'Play'}
          className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center border border-white/15 hover:bg-black/70 transition-colors"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute' : 'Mute'}
          className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center border border-white/15 hover:bg-black/70 transition-colors"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Interactive Scrubber */}
      <div className="absolute bottom-0 left-0 right-0 z-20 px-3 pb-2">
        <input
          type="range"
          min={0}
          max={isRealVideo && videoRef.current?.duration ? videoRef.current.duration : totalSec}
          step={0.1}
          value={progress}
          aria-label="Seek video timeline"
          onChange={(e) => {
            const val = Number(e.target.value);
            setProgress(val);
            if (isRealVideo && videoRef.current) {
              videoRef.current.currentTime = val;
            }
          }}
          className="w-full h-1 accent-violet-500 cursor-pointer opacity-80 hover:opacity-100"
        />
        <div className="w-full h-0.5 bg-white/20 rounded-full overflow-hidden -mt-2 pointer-events-none">
          <div className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all duration-150" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
