import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Image as ImageIcon,
  Mic,
  Phone,
  Plus,
  Send,
  Square,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadMedia } from '../lib/api';
import type { ChatMessage, Conversation, User } from '../types';
import { SafeAvatar, SafeMedia } from './MediaImage';

interface ChatViewProps {
  currentUser: User;
  incomingWsEvent: { event: string; payload: any } | null;
  onStartCall: (targetUser: { id: number; username: string; display_name: string; avatar_url: string }, mode: 'audio' | 'video') => void;
  onUnreadChange: () => void;
  onNotify: (msg: string) => void;
}

export function ChatView({
  currentUser,
  incomingWsEvent,
  onStartCall,
  onUnreadChange,
  onNotify,
}: ChatViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [directoryUsers, setDirectoryUsers] = useState<User[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);
  const [groupName, setGroupName] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async () => {
    try {
      const list = await apiFetch<Conversation[]>('/api/conversations');
      setConversations(list);
      if (!activeId && list.length > 0) {
        setActiveId(list[0].id);
      }
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeId) return;
    apiFetch<ChatMessage[]>(`/api/conversations/${activeId}/messages`)
      .then((msgs) => {
        setMessages(msgs);
        setConversations((prev) => prev.map((c) => (c.id === activeId ? { ...c, unreadCount: 0 } : c)));
        onUnreadChange();
      })
      .catch((err) => onNotify(err.message));
  }, [activeId, onNotify, onUnreadChange]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Handle incoming real-time WebSocket events
  useEffect(() => {
    if (!incomingWsEvent) return;
    const { event, payload } = incomingWsEvent;

    if (event === 'chat:message') {
      const msg = payload as ChatMessage;
      if (msg.conversation_id === activeId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_id !== currentUser.id) {
          apiFetch(`/api/conversations/${activeId}/messages`).catch(() => {});
        }
      }
      loadConversations();
    } else if (event === 'chat:reaction') {
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.messageId ? { ...m, reactions_json: payload.reactions_json } : m))
      );
    } else if (event === 'chat:read') {
      if (payload.conversationId === activeId) {
        setMessages((prev) => prev.map((m) => (m.sender_id === currentUser.id ? { ...m, is_read: 1 } : m)));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingWsEvent]);

  const activeConv = conversations.find((c) => c.id === activeId) || null;
  const peerMember = activeConv && !activeConv.is_group ? activeConv.members.find((m) => m.id !== currentUser.id) : null;

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !text.trim()) return;
    const body = text.trim();
    setText('');
    try {
      const msg = await apiFetch<ChatMessage>(`/api/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ type: 'text', body }),
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const sendMediaAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeId) return;
    try {
      const uploaded = await uploadMedia(file);
      const type = file.type.startsWith('video/') ? 'video' : 'photo';
      const msg = await apiFetch<ChatMessage>(`/api/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ type, body: file.name, mediaUrl: uploaded.url }),
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleVoiceRecording = async () => {
    if (!activeId) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        try {
          const uploaded = await uploadMedia(blob, `voice_${Date.now()}.webm`);
          const msg = await apiFetch<ChatMessage>(`/api/conversations/${activeId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ type: 'voice', body: 'Voice message', mediaUrl: uploaded.url }),
          });
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        } catch (err: any) {
          onNotify(err.message);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch {
      onNotify('Microphone permission is required for voice messages.');
    }
  };

  const reactToMessage = async (messageId: number, emoji: string) => {
    try {
      await apiFetch(`/api/messages/${messageId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const openNewChatModal = async () => {
    setShowNewChat(true);
    try {
      const res = await apiFetch<{ users: User[] }>('/api/explore');
      setDirectoryUsers(res.users);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const createConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMembers.length === 0) return;
    const isGroup = selectedMembers.length > 1 || Boolean(groupName.trim());
    try {
      const created = await apiFetch<{ id: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ memberIds: selectedMembers, isGroup, name: groupName }),
      });
      setShowNewChat(false);
      setSelectedMembers([]);
      setGroupName('');
      await loadConversations();
      setActiveId(created.id);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[74vh] md:h-[78vh]">
      {/* Conversations List */}
      <div className={`md:col-span-4 border-r border-zinc-200 dark:border-zinc-800/80 flex flex-col ${activeConv ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
          <h2 className="font-display font-bold text-base">Messages</h2>
          <button
            type="button"
            onClick={openNewChatModal}
            aria-label="New conversation"
            className="w-9 h-9 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 hover:bg-violet-600/20 flex items-center justify-center"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/50">
          {conversations.map((c) => {
            const peer = !c.is_group ? c.members.find((m) => m.id !== currentUser.id) : null;
            const title = c.is_group ? c.name || 'Group Chat' : peer?.display_name || 'Direct Message';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                  c.id === activeId
                    ? 'bg-violet-600/10 dark:bg-violet-500/10'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                }`}
              >
                {c.is_group ? (
                  <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-violet-600 to-blue-600 text-white flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                ) : (
                  <SafeAvatar src={peer?.avatar_url} name={title} size="md" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{title}</span>
                    {c.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-mono-num font-bold">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 truncate mt-0.5">
                    {c.lastMessage
                      ? `${c.lastMessage.sender_username}: ${c.lastMessage.body || c.lastMessage.type}`
                      : 'No messages yet'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Thread */}
      <div className={`md:col-span-8 flex flex-col min-h-0 ${!activeConv ? 'hidden md:flex' : 'flex'}`}>
        {activeConv ? (
          <>
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="md:hidden text-xs font-semibold text-violet-600 dark:text-violet-400"
                >
                  Back
                </button>
                {activeConv.is_group ? (
                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-violet-600 to-blue-600 text-white flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                ) : (
                  <SafeAvatar src={peerMember?.avatar_url} name={peerMember?.display_name || 'Chat'} size="sm" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {activeConv.is_group ? activeConv.name : peerMember?.display_name}
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {activeConv.is_group
                      ? `${activeConv.members.length} members`
                      : `@${peerMember?.username}`}
                  </p>
                </div>
              </div>

              {peerMember && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStartCall(peerMember, 'audio')}
                    aria-label="Voice call"
                    className="w-9 h-9 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(peerMember, 'video')}
                    aria-label="Video call"
                    className="w-9 h-9 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m) => {
                const mine = m.sender_id === currentUser.id;
                const reactions = JSON.parse(m.reactions_json || '{}') as Record<string, number>;
                const reactionEntries = Object.entries(reactions);
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {!mine && activeConv.is_group === 1 && (
                      <span className="text-[11px] text-zinc-500 mb-1 ml-1">@{m.sender_username}</span>
                    )}
                    <div
                      className={`group relative max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        mine
                          ? 'bg-gradient-to-tr from-violet-600 to-blue-600 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {m.type === 'photo' && m.media_url && (
                        <div className="w-56 aspect-[4/3] rounded-xl overflow-hidden mb-1.5 bg-black">
                          <SafeMedia src={m.media_url} alt={m.body || 'Photo attachment'} />
                        </div>
                      )}
                      {m.type === 'video' && m.media_url && (
                        <div className="w-56 aspect-video rounded-xl overflow-hidden mb-1.5 bg-black">
                          <SafeMedia src={m.media_url} alt={m.body || 'Video attachment'} isVideo />
                        </div>
                      )}
                      {m.type === 'voice' && m.media_url && (
                        <audio controls src={m.media_url} className="w-52 h-8 mb-1" />
                      )}
                      {m.body && <p className="leading-snug">{m.body}</p>}

                      {/* Quick React bar on hover */}
                      <div
                        className={`hidden group-hover:flex items-center gap-1 absolute -top-7 ${
                          mine ? 'right-0' : 'left-0'
                        } bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-full px-2 py-0.5 shadow-md z-10`}
                      >
                        {['❤️', '🔥', '👏', '😂'].map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => reactToMessage(m.id, em)}
                            className="text-xs hover:scale-125 transition-transform"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 mt-1 px-1 text-[10px] text-zinc-500">
                      {reactionEntries.map(([em, count]) => (
                        <span key={em} className="mr-1">
                          {em} {count}
                        </span>
                      ))}
                      <span>{formatRelativeTime(m.created_at)}</span>
                      {mine &&
                        (m.is_read ? (
                          <CheckCheck className="w-3.5 h-3.5 text-blue-500" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-zinc-400" />
                        ))}
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={sendMessage}
              className="p-3 border-t border-zinc-200 dark:border-zinc-800/80 flex items-center gap-2"
            >
              <label
                aria-label="Send photo or video"
                className="w-10 h-10 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer text-zinc-500 shrink-0"
              >
                <ImageIcon className="w-5 h-5" />
                <input type="file" accept="image/*,video/*" onChange={sendMediaAttachment} className="hidden" />
              </label>

              <button
                type="button"
                onClick={toggleVoiceRecording}
                aria-label={recording ? 'Stop voice recording' : 'Record voice message'}
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  recording
                    ? 'bg-red-600 text-white'
                    : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500'
                }`}
              >
                {recording ? <Square className="w-4 h-4 fill-white" /> : <Mic className="w-5 h-5" />}
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={recording ? 'Recording voice note...' : 'Message...'}
                className="flex-1 h-10 px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-1 focus:ring-violet-600"
              />

              <button
                type="submit"
                aria-label="Send message"
                className="w-10 h-10 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-zinc-500 p-6 text-center">
            Select a conversation or create a new 1:1 / group chat.
          </div>
        )}
      </div>

      {/* New Chat / Group Modal */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={createConversation}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F1017] border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">New Message or Group</h3>
              <button type="button" onClick={() => setShowNewChat(false)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            {selectedMembers.length > 1 && (
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name (optional)"
                className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
              />
            )}
            <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
              {directoryUsers.map((u) => {
                const checked = selectedMembers.includes(u.id);
                return (
                  <label key={u.id} className="py-2.5 flex items-center justify-between cursor-pointer">
                    <div className="flex items-center gap-3">
                      <SafeAvatar src={u.avatar_url} name={u.display_name} size="sm" />
                      <div>
                        <p className="text-sm font-semibold">{u.display_name}</p>
                        <p className="text-xs text-zinc-500">@{u.username}</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedMembers((prev) =>
                          checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                        )
                      }
                      className="w-4 h-4 accent-violet-600"
                    />
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              disabled={selectedMembers.length === 0}
              className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-sm font-semibold disabled:opacity-40"
            >
              Start Conversation ({selectedMembers.length})
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
