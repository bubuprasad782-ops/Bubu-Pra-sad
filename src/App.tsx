import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Compass,
  Film,
  Home,
  MessageCircle,
  Moon,
  PhoneOff,
  PlusSquare,
  Radio,
  Send,
  Shield,
  Sparkles,
  Sun,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { AuthScreen } from './components/AuthScreen';
import { ChatView } from './components/ChatView';
import { CreateModal } from './components/CreateModal';
import { CreatorStudioView } from './components/CreatorStudioView';
import { ExploreView } from './components/ExploreView';
import { FeedPostCard } from './components/FeedPostCard';
import { SafeAvatar } from './components/MediaImage';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { ReelsView } from './components/ReelsView';
import { StoryBarAndViewer } from './components/StoryBarAndViewer';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import type { Conversation, LiveStream, Post, StoryItem, User } from './types';

type ActiveTab =
  | 'home'
  | 'explore'
  | 'reels'
  | 'chat'
  | 'notifications'
  | 'profile'
  | 'creator'
  | 'admin';

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [profileUsername, setProfileUsername] = useState<string>('');
  const [showCreate, setShowCreate] = useState<'post' | 'reel' | 'story' | 'live' | null>(null);

  // Feed & Stories
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasMoreFeed, setHasMoreFeed] = useState(true);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<User[]>([]);

  // Real-time WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [wsEvent, setWsEvent] = useState<{ event: string; payload: any } | null>(null);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [activeLive, setActiveLive] = useState<{ stream: LiveStream; isHost: boolean } | null>(null);
  const [liveComments, setLiveComments] = useState<Array<{ id: number; username: string; text: string }>>([]);
  const [liveInput, setLiveInput] = useState('');

  // Call overlay
  const [activeCall, setActiveCall] = useState<{
    peer: { id: number; username: string; display_name: string; avatar_url: string };
    mode: 'audio' | 'video';
    status: 'ringing' | 'connected';
  } | null>(null);

  // Share to Chat modal
  const [sharePost, setSharePost] = useState<Post | null>(null);
  const [shareConversations, setShareConversations] = useState<Conversation[]>([]);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const refreshMe = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const me = await apiFetch<User>('/api/auth/me');
      setCurrentUser(me);
    } catch {
      // ignore
    }
  }, []);

  const loadInitialFeedAndStories = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const [feedRows, storyRows, exploreRes] = await Promise.all([
        apiFetch<Post[]>('/api/feed?limit=8&offset=0'),
        apiFetch<StoryItem[]>('/api/stories'),
        apiFetch<{ users: User[] }>('/api/explore'),
      ]);
      setPosts(feedRows);
      setHasMoreFeed(feedRows.length === 8);
      setStories(storyRows);
      setSuggestedUsers(exploreRes.users.slice(0, 4));
    } catch (err: any) {
      notify(err.message);
    } finally {
      setLoadingFeed(false);
    }
  }, [notify]);

  const loadMoreFeed = useCallback(async () => {
    if (loadingFeed || !hasMoreFeed) return;
    setLoadingFeed(true);
    try {
      const more = await apiFetch<Post[]>(`/api/feed?limit=8&offset=${posts.length}`);
      setPosts((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        return [...prev, ...more.filter((m) => !ids.has(m.id))];
      });
      setHasMoreFeed(more.length === 8);
    } catch {
      // ignore
    } finally {
      setLoadingFeed(false);
    }
  }, [loadingFeed, hasMoreFeed, posts.length]);

  // Infinite Scroll observer
  useEffect(() => {
    if (activeTab !== 'home' || !feedEndRef.current) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMoreFeed();
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(feedEndRef.current);
    return () => obs.disconnect();
  }, [activeTab, loadMoreFeed]);

  // WebSocket setup when authenticated
  useEffect(() => {
    const token = getAuthToken();
    if (!currentUser || !token) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { event: string; payload: any };
        setWsEvent(msg);
        if (msg.event === 'notification:new') {
          refreshMe();
          if (msg.payload?.body) {
            notify(`${msg.payload.actor_username ? `@${msg.payload.actor_username} ` : ''}${msg.payload.body}`);
          }
        } else if (msg.event === 'chat:message') {
          refreshMe();
        } else if (msg.event === 'live:list') {
          setLiveStreams(msg.payload || []);
        } else if (msg.event === 'live:comment') {
          setLiveComments((prev) => [...prev.slice(-30), msg.payload]);
        } else if (msg.event === 'call:signal') {
          if (msg.payload.action === 'ring') {
            setActiveCall({
              peer: {
                id: msg.payload.fromUserId,
                username: msg.payload.fromUsername,
                display_name: msg.payload.fromDisplayName,
                avatar_url: msg.payload.fromAvatar,
              },
              mode: msg.payload.mode,
              status: 'ringing',
            });
          } else if (msg.payload.action === 'end') {
            setActiveCall(null);
          } else if (msg.payload.action === 'accept') {
            setActiveCall((c) => (c ? { ...c, status: 'connected' } : null));
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [currentUser?.id, notify, refreshMe]);

  const handleAuthenticated = (user: User) => {
    setCurrentUser(user);
    setProfileUsername(user.username);
    setActiveTab('home');
    refreshMe();
    loadInitialFeedAndStories();
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setCurrentUser(null);
    setPosts([]);
    setStories([]);
  };

  const openProfile = (username: string) => {
    setProfileUsername(username);
    setActiveTab('profile');
  };

  const openShareModal = async (post: Post) => {
    setSharePost(post);
    try {
      const convs = await apiFetch<Conversation[]>('/api/conversations');
      setShareConversations(convs);
    } catch (err: any) {
      notify(err.message);
    }
  };

  const sendPostToConversation = async (convId: number) => {
    if (!sharePost) return;
    try {
      await apiFetch(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          type: sharePost.type === 'reel' ? 'video' : 'photo',
          body: `Shared @${sharePost.username}'s ${sharePost.type}: "${sharePost.caption.slice(0, 60)}"`,
          mediaUrl: sharePost.media_url,
        }),
      });
      setSharePost(null);
      notify('Shared to chat!');
    } catch (err: any) {
      notify(err.message);
    }
  };

  const startLiveStream = (title: string) => {
    if (!currentUser || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ event: 'live:start', payload: { title } }));
    setLiveComments([]);
    setActiveLive({
      stream: {
        streamId: currentUser.id,
        hostId: currentUser.id,
        hostUsername: currentUser.username,
        hostAvatar: currentUser.avatar_url,
        title,
        viewerCount: 1,
      },
      isHost: true,
    });
  };

  const joinLiveStream = (stream: LiveStream) => {
    if (!wsRef.current) return;
    wsRef.current.send(JSON.stringify({ event: 'live:join', payload: { streamId: stream.streamId } }));
    setLiveComments([]);
    setActiveLive({ stream, isHost: stream.hostId === currentUser?.id });
  };

  const sendLiveComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLive || !liveInput.trim() || !wsRef.current) return;
    wsRef.current.send(
      JSON.stringify({
        event: 'live:comment',
        payload: { streamId: activeLive.stream.streamId, text: liveInput.trim() },
      })
    );
    setLiveInput('');
  };

  const startCall = (
    peer: { id: number; username: string; display_name: string; avatar_url: string },
    mode: 'audio' | 'video'
  ) => {
    setActiveCall({ peer, mode, status: 'ringing' });
    wsRef.current?.send(
      JSON.stringify({ event: 'call:signal', payload: { targetUserId: peer.id, mode, action: 'ring' } })
    );
  };

  if (!currentUser) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#07070B] text-zinc-950 dark:text-zinc-50 flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex flex-col justify-between w-64 shrink-0 sticky top-0 h-screen border-r border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#0A0B10] px-4 py-6">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-3 px-2 text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 to-blue-600 flex items-center justify-center shadow-lg shadow-violet-600/20">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 5l8 14L20 5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="12" cy="9" r="2" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div>
              <span className="font-display text-lg font-extrabold tracking-tight block leading-none">VYGRAM</span>
              <span className="text-[10px] tracking-widest text-zinc-500 uppercase">Share Your World</span>
            </div>
          </button>

          <nav className="space-y-1">
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'explore', label: 'Explore', icon: Compass },
              { id: 'reels', label: 'Reels', icon: Film },
              { id: 'chat', label: 'Messages', icon: MessageCircle, badge: currentUser.unread_messages },
              { id: 'notifications', label: 'Notifications', icon: Bell, badge: currentUser.unread_notifications },
              { id: 'creator', label: 'Creator Studio', icon: Sparkles },
              ...(currentUser.role === 'admin' ? [{ id: 'admin', label: 'Admin Console', icon: Shield }] : []),
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id as ActiveTab)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-violet-600/15 to-blue-600/10 text-violet-600 dark:text-violet-400 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-mono-num font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowCreate('post')}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-md shadow-violet-600/15 hover:from-violet-500 hover:to-blue-500 transition-all mt-2"
            >
              <PlusSquare className="w-5 h-5" />
              <span>Create</span>
            </button>
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="w-full px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-3"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{darkMode ? 'Light mode' : 'Dark mode'}</span>
          </button>

          <button
            type="button"
            onClick={() => openProfile(currentUser.username)}
            className={`w-full px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-colors ${
              activeTab === 'profile' && profileUsername === currentUser.username
                ? 'bg-zinc-100 dark:bg-zinc-900'
                : 'hover:bg-zinc-100 dark:hover:bg-zinc-900'
            }`}
          >
            <SafeAvatar src={currentUser.avatar_url} name={currentUser.display_name} size="sm" />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">{currentUser.display_name}</p>
              <p className="text-[11px] text-zinc-500 truncate">@{currentUser.username}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top Header (<56px height) */}
      <header className="md:hidden sticky top-0 z-30 h-13 px-4 bg-white/90 dark:bg-[#07070B]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap"
        >
          VYGRAM
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle theme"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            aria-label="Notifications"
            className="relative w-10 h-10 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300"
          >
            <Bell className="w-5 h-5" />
            {(currentUser.unread_notifications || 0) > 0 && (
              <span className="absolute top-1.5 right-1.5 px-1 min-w-[16px] h-4 rounded-full bg-violet-600 text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                {currentUser.unread_notifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            aria-label="Messages"
            className="relative w-10 h-10 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300"
          >
            <MessageCircle className="w-5 h-5" />
            {(currentUser.unread_messages || 0) > 0 && (
              <span className="absolute top-1.5 right-1.5 px-1 min-w-[16px] h-4 rounded-full bg-blue-600 text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                {currentUser.unread_messages}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10">
        <div
          className={`mx-auto px-3 sm:px-6 pt-4 md:pt-7 ${
            activeTab === 'home' ? 'max-w-5xl' : 'max-w-4xl'
          }`}
        >
          {activeTab === 'home' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
              <div className="xl:col-span-8 space-y-5">
                <StoryBarAndViewer
                  stories={stories}
                  liveStreams={liveStreams}
                  currentUser={currentUser}
                  onAddStoryClick={() => setShowCreate('story')}
                  onJoinLive={joinLiveStream}
                  onStoryUpdated={loadInitialFeedAndStories}
                  onNotify={notify}
                />

                {posts.length === 0 && !loadingFeed ? (
                  <div className="p-10 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
                    <p className="font-display font-bold">Your feed is quiet</p>
                    <p className="text-xs text-zinc-500">Follow creators in Explore or share your first photo or Reel.</p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {posts.map((post) => (
                      <FeedPostCard
                        key={post.id}
                        post={post}
                        currentUser={currentUser}
                        onOpenProfile={openProfile}
                        onPostMutated={(id, patch) =>
                          setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)))
                        }
                        onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                        onShareToChat={openShareModal}
                        onNotify={notify}
                      />
                    ))}
                  </div>
                )}

                <div ref={feedEndRef} className="py-4 text-center text-xs text-zinc-500">
                  {loadingFeed ? 'Loading more posts...' : hasMoreFeed ? 'Scroll for more' : 'You are all caught up'}
                </div>
              </div>

              {/* Desktop Right Contextual Rail */}
              <aside className="hidden xl:block xl:col-span-4 space-y-5">
                <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold">Suggested for you</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('explore')}
                      className="text-xs font-semibold text-violet-600 dark:text-violet-400"
                    >
                      See all
                    </button>
                  </div>
                  <div className="space-y-3">
                    {suggestedUsers.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openProfile(u.username)}
                          className="flex items-center gap-2.5 min-w-0 text-left"
                        >
                          <SafeAvatar src={u.avatar_url} name={u.display_name} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">@{u.username}</p>
                            <p className="text-[11px] text-zinc-500 truncate">{u.display_name}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => openProfile(u.username)}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0"
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 space-y-2">
                  <h3 className="font-display text-sm font-bold">Creator Monetization</h3>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    Unlock Reels Rewards and Digital Gifts starting at 100 genuine followers.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('creator')}
                    className="w-full mt-1 py-2 rounded-xl bg-gradient-to-r from-violet-600/15 to-blue-600/15 text-violet-600 dark:text-violet-300 text-xs font-semibold hover:from-violet-600/25 hover:to-blue-600/25 transition-colors"
                  >
                    Open Creator Studio
                  </button>
                </div>
              </aside>
            </div>
          )}

          {activeTab === 'explore' && (
            <ExploreView currentUser={currentUser} onOpenProfile={openProfile} onNotify={notify} />
          )}

          {activeTab === 'reels' && (
            <ReelsView
              currentUser={currentUser}
              onOpenProfile={openProfile}
              onShareToChat={openShareModal}
              onNotify={notify}
            />
          )}

          {activeTab === 'chat' && (
            <ChatView
              currentUser={currentUser}
              incomingWsEvent={wsEvent}
              onStartCall={startCall}
              onUnreadChange={refreshMe}
              onNotify={notify}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView onOpenProfile={openProfile} onAllRead={refreshMe} onNotify={notify} />
          )}

          {activeTab === 'creator' && (
            <CreatorStudioView
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              onNotify={notify}
            />
          )}

          {activeTab === 'admin' && currentUser.role === 'admin' && <AdminPanelView onNotify={notify} />}

          {activeTab === 'profile' && (
            <ProfileView
              username={profileUsername || currentUser.username}
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              onLogout={handleLogout}
              onOpenCreatorStudio={() => setActiveTab('creator')}
              onOpenAdminPanel={() => setActiveTab('admin')}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed 5-Tab Bottom Navigation: Home | Explore | Create | Reels | Profile */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#0A0B10]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800/80 grid grid-cols-5 items-center"
      >
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'explore', label: 'Explore', icon: Compass },
          { id: 'create', label: 'Create', icon: PlusSquare },
          { id: 'reels', label: 'Reels', icon: Film },
          { id: 'profile', label: 'Profile', icon: UserIcon },
        ].map((tab) => {
          const Icon = tab.icon;
          const active =
            tab.id === 'profile'
              ? activeTab === 'profile'
              : tab.id !== 'create' && activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'create') {
                  setShowCreate('post');
                } else if (tab.id === 'profile') {
                  openProfile(currentUser.username);
                } else {
                  setActiveTab(tab.id as ActiveTab);
                }
              }}
              className={`h-full flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-violet-600 dark:text-violet-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Icon className={`w-5 h-5 ${tab.id === 'create' ? 'text-blue-600 dark:text-blue-400' : ''}`} />
              <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Create Post / Reel / Story / Live Modal */}
      {showCreate && (
        <CreateModal
          initialMode={showCreate}
          onClose={() => setShowCreate(null)}
          onPostCreated={(newPost) => {
            setPosts((prev) => [newPost, ...prev]);
            if (newPost.type === 'reel') setActiveTab('reels');
            else setActiveTab('home');
          }}
          onStoryCreated={(newStory) => setStories((prev) => [newStory, ...prev])}
          onStartLive={startLiveStream}
          onNotify={notify}
        />
      )}

      {/* Share to Chat Modal */}
      {sharePost && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Share Post to Chat</h3>
              <button type="button" onClick={() => setSharePost(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {shareConversations.map((c) => {
                const peer = !c.is_group ? c.members.find((m) => m.id !== currentUser.id) : null;
                const title = c.is_group ? c.name || 'Group' : peer?.display_name || 'Chat';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => sendPostToConversation(c.id)}
                    className="w-full p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-violet-500 flex items-center justify-between text-left"
                  >
                    <span className="text-sm font-semibold">{title}</span>
                    <Send className="w-4 h-4 text-violet-500" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Phase 4: Live Stream Modal */}
      {activeLive && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md h-[80vh] rounded-3xl bg-zinc-950 border border-white/15 overflow-hidden flex flex-col justify-between p-5 relative">
            <div className="flex items-center justify-between z-10">
              <div className="flex items-center gap-2.5">
                <SafeAvatar src={activeLive.stream.hostAvatar} name={activeLive.stream.hostUsername} size="sm" />
                <div>
                  <p className="text-sm font-bold text-white">@{activeLive.stream.hostUsername}</p>
                  <p className="text-xs text-rose-400 flex items-center gap-1">
                    <Radio className="w-3 h-3" />
                    <span>LIVE · {activeLive.stream.title}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (activeLive.isHost) {
                    wsRef.current?.send(JSON.stringify({ event: 'live:end' }));
                  }
                  setActiveLive(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
              >
                {activeLive.isHost ? 'End Live' : 'Leave'}
              </button>
            </div>

            <div className="flex-1 flex items-center justify-center text-center text-zinc-400 text-xs">
              Real-time broadcast stream active via WebSocket channel #{activeLive.stream.streamId}
            </div>

            <div className="space-y-3 z-10">
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {liveComments.map((c) => (
                  <p key={c.id} className="text-xs text-white">
                    <span className="font-bold text-violet-300 mr-1.5">@{c.username}</span>
                    <span>{c.text}</span>
                  </p>
                ))}
              </div>
              <form onSubmit={sendLiveComment} className="flex gap-2">
                <input
                  type="text"
                  value={liveInput}
                  onChange={(e) => setLiveInput(e.target.value)}
                  placeholder="Say something live..."
                  className="flex-1 h-10 px-4 rounded-full bg-white/10 border border-white/15 text-sm text-white focus:outline-none"
                />
                <button type="submit" className="px-4 h-10 rounded-full bg-violet-600 text-white text-xs font-semibold">
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Phase 4: Voice & Video Call Modal */}
      {activeCall && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/15 p-8 text-center text-white space-y-6">
            <div className="mx-auto w-24 h-24">
              <SafeAvatar src={activeCall.peer.avatar_url} name={activeCall.peer.display_name} size="xl" />
            </div>
            <div>
              <p className="font-display text-xl font-bold">{activeCall.peer.display_name}</p>
              <p className="text-xs text-zinc-400 mt-1">
                {activeCall.mode === 'video' ? 'VYGRAM Encrypted Video Call' : 'VYGRAM Voice Call'} ·{' '}
                {activeCall.status === 'ringing' ? 'Calling...' : 'Connected'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-4">
              {activeCall.status === 'ringing' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveCall((c) => (c ? { ...c, status: 'connected' } : null));
                    wsRef.current?.send(
                      JSON.stringify({
                        event: 'call:signal',
                        payload: { targetUserId: activeCall.peer.id, action: 'accept' },
                      })
                    );
                  }}
                  className="w-14 h-14 rounded-full bg-emerald-600 flex items-center justify-center hover:bg-emerald-500"
                >
                  <Video className="w-6 h-6" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  wsRef.current?.send(
                    JSON.stringify({
                      event: 'call:signal',
                      payload: { targetUserId: activeCall.peer.id, action: 'end' },
                    })
                  );
                  setActiveCall(null);
                }}
                aria-label="End call"
                className="w-14 h-14 rounded-full bg-red-600 flex items-center justify-center hover:bg-red-500"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Banner */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
