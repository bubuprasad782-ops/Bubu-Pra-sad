import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  ExternalLink,
  Film,
  Grid3X3,
  Lock,
  LogOut,
  Settings,
  Shield,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactNumber, uploadMedia } from '../lib/api';
import type { Post, User } from '../types';
import { SafeAvatar, SafeMedia } from './MediaImage';

interface ProfileViewProps {
  username: string;
  currentUser: User;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onOpenCreatorStudio: () => void;
  onOpenAdminPanel: () => void;
  onNotify: (msg: string) => void;
}

interface ProfileResponse extends User {
  followers_count: number;
  following_count: number;
  follow_status: 'none' | 'pending' | 'accepted';
  is_blocked: boolean;
  can_view_content: boolean;
  posts: Post[];
  saved: Post[];
  highlights: Array<{ id: number; media_url: string; highlight_title: string; caption: string }>;
}

export function ProfileView({
  username,
  currentUser,
  onUserUpdated,
  onLogout,
  onOpenCreatorStudio,
  onOpenAdminPanel,
  onNotify,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'posts' | 'reels' | 'saved'>('posts');
  const [showEdit, setShowEdit] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showMobileDocs, setShowMobileDocs] = useState(false);

  // Edit state
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editAvatar, setEditAvatar] = useState('');

  // Security & Privacy state
  const [followRequests, setFollowRequests] = useState<User[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<User[]>([]);

  const isOwn = username.toLowerCase() === currentUser.username.toLowerCase();

  const loadProfile = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ProfileResponse>(`/api/users/${encodeURIComponent(username)}`);
      setProfile(data);
      setEditName(data.display_name);
      setEditBio(data.bio);
      setEditWebsite(data.website || '');
      setEditAvatar(data.avatar_url);
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const loadSecurityLists = async () => {
    try {
      const [reqs, blocks] = await Promise.all([
        apiFetch<User[]>('/api/follow-requests'),
        apiFetch<User[]>('/api/blocks'),
      ]);
      setFollowRequests(reqs);
      setBlockedUsers(blocks);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleFollow = async () => {
    if (!profile) return;
    try {
      const res = await apiFetch<{ status: 'none' | 'pending' | 'accepted'; followers_count: number }>(
        `/api/users/${profile.id}/follow`,
        { method: 'POST' }
      );
      setProfile((p) => (p ? { ...p, follow_status: res.status, followers_count: res.followers_count } : null));
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiFetch<User>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editName,
          bio: editBio,
          website: editWebsite,
          avatarUrl: editAvatar,
        }),
      });
      onUserUpdated({ ...currentUser, ...updated });
      setShowEdit(false);
      await loadProfile();
      onNotify('Profile updated.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadMedia(file);
      setEditAvatar(uploaded.url);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const togglePrivacySetting = async (field: 'isPrivate' | 'safeMode', val: boolean) => {
    try {
      const updated = await apiFetch<User>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: val }),
      });
      onUserUpdated({ ...currentUser, ...updated });
      setProfile((p) => (p ? { ...p, ...updated } : null));
      onNotify('Privacy setting saved.');
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const respondRequest = async (followerId: number, action: 'accept' | 'decline') => {
    await apiFetch(`/api/follow-requests/${followerId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    setFollowRequests((prev) => prev.filter((r) => r.id !== followerId));
    loadProfile();
  };

  const unblockUser = async (targetId: number) => {
    await apiFetch(`/api/users/${targetId}/block`, { method: 'POST' });
    setBlockedUsers((prev) => prev.filter((b) => b.id !== targetId));
    onNotify('User unblocked.');
  };

  if (loading || !profile) {
    return <div className="py-16 text-center text-sm text-zinc-500">Loading profile...</div>;
  }

  const displayedPosts =
    tab === 'saved'
      ? profile.saved
      : tab === 'reels'
        ? profile.posts.filter((p) => p.type === 'reel' || p.type === 'video')
        : profile.posts;

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <div className="bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl p-5 md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <SafeAvatar src={profile.avatar_url} name={profile.display_name} size="xl" />

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display text-xl font-bold truncate">{profile.display_name}</h1>
                  {profile.is_verified === 1 && <BadgeCheck className="w-5 h-5 text-blue-500 shrink-0" />}
                  {profile.is_private === 1 && <Lock className="w-4 h-4 text-zinc-400 shrink-0" />}
                </div>
                <p className="text-sm text-zinc-500">@{profile.username}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOwn ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowEdit(true)}
                      className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                      Edit profile
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCreatorStudio}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Creator Studio</span>
                    </button>
                    {currentUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={onOpenAdminPanel}
                        className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Admin</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        loadSecurityLists();
                        setShowSecurity(true);
                      }}
                      aria-label="Privacy and Security Settings"
                      className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onLogout}
                      aria-label="Sign out"
                      className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 text-red-500 flex items-center justify-center hover:bg-red-500/10"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={toggleFollow}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                      profile.follow_status === 'accepted'
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                        : profile.follow_status === 'pending'
                          ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                          : 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                    }`}
                  >
                    {profile.follow_status === 'accepted' ? (
                      <>
                        <UserCheck className="w-4 h-4" />
                        <span>Following</span>
                      </>
                    ) : profile.follow_status === 'pending' ? (
                      <span>Requested</span>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-6 text-sm">
              <div>
                <span className="font-bold font-mono-num">{profile.posts.length}</span>{' '}
                <span className="text-zinc-500">posts</span>
              </div>
              <div>
                <span className="font-bold font-mono-num">{formatCompactNumber(profile.followers_count)}</span>{' '}
                <span className="text-zinc-500">followers</span>
              </div>
              <div>
                <span className="font-bold font-mono-num">{formatCompactNumber(profile.following_count)}</span>{' '}
                <span className="text-zinc-500">following</span>
              </div>
            </div>

            {profile.bio && <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">{profile.bio}</p>}
            {profile.website && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 flex items-center gap-1">
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{profile.website}</span>
              </p>
            )}
          </div>
        </div>

        {/* Story Highlights Shelf */}
        {profile.highlights.length > 0 && (
          <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800/80 flex items-center gap-4 overflow-x-auto no-scrollbar">
            {profile.highlights.map((h) => (
              <div key={h.id} className="flex flex-col items-center gap-1.5 shrink-0">
                <div className="w-14 h-14 rounded-full p-[2px] border border-zinc-300 dark:border-zinc-700 overflow-hidden">
                  <img
                    src={h.media_url}
                    alt={h.highlight_title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>
                <span className="text-[11px] text-zinc-500 truncate max-w-[64px]">{h.highlight_title}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Private Account Lock */}
      {!profile.can_view_content ? (
        <div className="py-16 text-center bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 rounded-2xl space-y-2">
          <Lock className="w-8 h-8 mx-auto text-zinc-400" />
          <p className="font-display font-bold text-base">This account is private</p>
          <p className="text-xs text-zinc-500">Send a follow request to see @{profile.username}'s photos and Reels.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Grid Tabs */}
          <div className="flex items-center border-b border-zinc-200 dark:border-zinc-800 gap-6">
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`pb-3 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
                tab === 'posts'
                  ? 'border-violet-600 text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
              <span>Posts</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('reels')}
              className={`pb-3 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
                tab === 'reels'
                  ? 'border-violet-600 text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Reels</span>
            </button>
            {isOwn && (
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`pb-3 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
                  tab === 'saved'
                    ? 'border-violet-600 text-zinc-950 dark:text-white'
                    : 'border-transparent text-zinc-500'
                }`}
              >
                <Bookmark className="w-4 h-4" />
                <span>Saved</span>
              </button>
            )}
          </div>

          {displayedPosts.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">No items in this section yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
              {displayedPosts.map((p) => (
                <div key={p.id} className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                  <SafeMedia src={p.thumbnail_url || p.media_url} alt={p.caption} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEdit && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={saveProfile}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Edit Profile</h3>
              <button type="button" onClick={() => setShowEdit(false)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <SafeAvatar src={editAvatar} name={editName} size="lg" />
              <label className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900">
                Change avatar
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
            </div>

            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Display Name"
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
            />
            <textarea
              rows={3}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Bio"
              className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
            />
            <input
              type="text"
              value={editWebsite}
              onChange={(e) => setEditWebsite(e.target.value)}
              placeholder="Website"
              className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
            />
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-sm font-semibold"
            >
              Save Changes
            </button>
          </form>
        </div>
      )}

      {/* Privacy, Security & Mobile Build Config Modal */}
      {showSecurity && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-5 my-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Privacy, Security & Builds</h3>
              <button type="button" onClick={() => setShowSecurity(false)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <div>
                  <p className="text-sm font-semibold">Private Account</p>
                  <p className="text-xs text-zinc-500">Approve new followers before they see your posts.</p>
                </div>
                <input
                  type="checkbox"
                  checked={profile.is_private === 1}
                  onChange={(e) => togglePrivacySetting('isPrivate', e.target.checked)}
                  className="w-4 h-4 accent-violet-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <div>
                  <p className="text-sm font-semibold">Age-Appropriate Safe Filter</p>
                  <p className="text-xs text-zinc-500">Filter sensitive or flagged community content.</p>
                </div>
                <input
                  type="checkbox"
                  checked={profile.safe_mode === 1}
                  onChange={(e) => togglePrivacySetting('safeMode', e.target.checked)}
                  className="w-4 h-4 accent-violet-600"
                />
              </label>
            </div>

            {/* Follow Requests */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                Follow Requests ({followRequests.length})
              </h4>
              {followRequests.length === 0 ? (
                <p className="text-xs text-zinc-500">No pending follow requests.</p>
              ) : (
                followRequests.map((req) => (
                  <div key={req.id} className="flex items-center justify-between py-2">
                    <div className="flex items-center gap-2.5">
                      <SafeAvatar src={req.avatar_url} name={req.display_name} size="xs" />
                      <span className="text-xs font-semibold">@{req.username}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => respondRequest(req.id, 'accept')}
                        className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => respondRequest(req.id, 'decline')}
                        className="px-2.5 py-1 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-xs"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Blocked Users */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                Blocked Accounts ({blockedUsers.length})
              </h4>
              {blockedUsers.length === 0 ? (
                <p className="text-xs text-zinc-500">You have not blocked anyone.</p>
              ) : (
                blockedUsers.map((b) => (
                  <div key={b.id} className="flex items-center justify-between py-1.5">
                    <span className="text-xs font-semibold">@{b.username}</span>
                    <button
                      type="button"
                      onClick={() => unblockUser(b.id)}
                      className="text-xs text-blue-600 dark:text-blue-400 font-medium"
                    >
                      Unblock
                    </button>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowMobileDocs((v) => !v)}
              className="w-full py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900"
            >
              {showMobileDocs ? 'Hide Android/iOS Build Commands' : 'View Android APK/AAB & iOS Build Config'}
            </button>

            {showMobileDocs && (
              <div className="p-3 rounded-xl bg-zinc-950 text-zinc-200 text-[11px] font-mono space-y-1.5 overflow-x-auto">
                <p>App ID: app.vygram.mobile</p>
                <p>Android AAB: npx cap sync android && ./gradlew bundleRelease</p>
                <p>iOS IPA: npx cap sync ios && xcodebuild -scheme VYGRAM archive</p>
                <p>PostgreSQL Schema: docs/POSTGRES_SCHEMA.sql</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
