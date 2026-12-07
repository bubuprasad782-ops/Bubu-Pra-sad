import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getUserByToken } from './auth.ts';
import { db } from './db.ts';

const userSockets = new Map<number, Set<WebSocket>>();
const liveRooms = new Map<number, { hostId: number; hostUsername: string; hostAvatar: string; title: string; viewers: Set<number> }>();

export function setupWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token') || '';
    const user = getUserByToken(token);

    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    if (!userSockets.has(user.id)) {
      userSockets.set(user.id, new Set());
    }
    userSockets.get(user.id)!.add(ws);

    // Send active live streams snapshot
    ws.send(
      JSON.stringify({
        event: 'live:list',
        payload: Array.from(liveRooms.entries()).map(([id, room]) => ({
          streamId: id,
          hostId: room.hostId,
          hostUsername: room.hostUsername,
          hostAvatar: room.hostAvatar,
          title: room.title,
          viewerCount: room.viewers.size,
        })),
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event: string; payload?: Record<string, any> };
        const p = msg.payload || {};

        if (msg.event === 'call:signal' && typeof p.targetUserId === 'number') {
          pushToUser(p.targetUserId, 'call:signal', {
            fromUserId: user.id,
            fromUsername: user.username,
            fromDisplayName: user.display_name,
            fromAvatar: user.avatar_url,
            mode: p.mode || 'video',
            action: p.action || 'ring',
          });
        } else if (msg.event === 'live:start') {
          const streamId = user.id;
          liveRooms.set(streamId, {
            hostId: user.id,
            hostUsername: user.username,
            hostAvatar: user.avatar_url,
            title: String(p.title || `${user.display_name} Live`).slice(0, 80),
            viewers: new Set([user.id]),
          });
          broadcastAll('live:list', getLiveList());
        } else if (msg.event === 'live:join' && typeof p.streamId === 'number') {
          const room = liveRooms.get(p.streamId);
          if (room) {
            room.viewers.add(user.id);
            broadcastAll('live:list', getLiveList());
          }
        } else if (msg.event === 'live:comment' && typeof p.streamId === 'number') {
          const room = liveRooms.get(p.streamId);
          if (room) {
            const commentPayload = {
              streamId: p.streamId,
              id: Date.now(),
              username: user.username,
              avatar_url: user.avatar_url,
              text: String(p.text || '').slice(0, 200),
            };
            for (const viewerId of room.viewers) {
              pushToUser(viewerId, 'live:comment', commentPayload);
            }
          }
        } else if (msg.event === 'live:end') {
          liveRooms.delete(user.id);
          broadcastAll('live:list', getLiveList());
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(user.id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(user.id);
        }
      }
      if (liveRooms.has(user.id)) {
        liveRooms.delete(user.id);
        broadcastAll('live:list', getLiveList());
      }
    });
  });

  return wss;
}

function getLiveList() {
  return Array.from(liveRooms.entries()).map(([id, room]) => ({
    streamId: id,
    hostId: room.hostId,
    hostUsername: room.hostUsername,
    hostAvatar: room.hostAvatar,
    title: room.title,
    viewerCount: room.viewers.size,
  }));
}

export function broadcastAll(event: string, payload: unknown) {
  const data = JSON.stringify({ event, payload });
  for (const sockets of userSockets.values()) {
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(data);
      }
    }
  }
}

export function pushToUser(userId: number, event: string, payload: unknown) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const data = JSON.stringify({ event, payload });
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(data);
    }
  }
}

export function pushToConversation(conversationId: number, event: string, payload: unknown) {
  const members = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(conversationId) as Array<{ user_id: number }>;
  for (const m of members) {
    pushToUser(m.user_id, event, payload);
  }
}
