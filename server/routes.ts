import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createSession, requireAdmin, requireAuth, type AuthRequest } from './auth.ts';
import { db, hashPassword, verifyPassword } from './db.ts';
import { pushToConversation, pushToUser } from './ws.ts';

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.ogg', '.mp3', '.wav', '.m4a']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = allowedExtensions.has(ext) ? ext : '.bin';
    cb(null, `vygram_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.has(ext) || file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/') || file.mimetype.startsWith('audio/')) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported media format'));
    }
  },
});

const blockedKeywords = ['scam-link', 'phishing-free-crypto', 'malware-download'];
function containsSpam(text: string): boolean {
  const lower = text.toLowerCase();
  return blockedKeywords.some((k) => lower.includes(k));
}

function getFollowerCount(userId: number): number {
  const row = db
    .prepare(`
      SELECT u.seed_follower_boost + (
        SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id AND f.status = 'accepted'
      ) as total
      FROM users u WHERE u.id = ?
    `)
    .get(userId) as { total: number } | undefined;
  return row ? row.total : 0;
}

function createNotification(userId: number, actorId: number | null, type: string, entityId: number | null, body: string) {
  if (actorId && userId === actorId) return;
  const result = db
    .prepare(`INSERT INTO notifications (user_id, actor_id, type, entity_id, body) VALUES (?, ?, ?, ?, ?)`)
    .run(userId, actorId, type, entityId, body);
  const notif = db
    .prepare(`
      SELECT n.*, u.username as actor_username, u.display_name as actor_name, u.avatar_url as actor_avatar
      FROM notifications n
      LEFT JOIN users u ON u.id = n.actor_id
      WHERE n.id = ?
    `)
    .get(Number(result.lastInsertRowid));
  pushToUser(userId, 'notification:new', notif);
}

export function registerRoutes(app: express.Application) {
  const router = express.Router();

  // ================= AUTHENTICATION =================
  router.post('/auth/signup', (req, res) => {
    try {
      const { username, displayName, email, phone, password, bio } = req.body as Record<string, string>;
      if (!username || !password || (!email && !phone)) {
        return res.status(400).json({ error: 'Username, password, and email or phone are required.' });
      }
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9._]/g, '');
      if (cleanUsername.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 valid characters.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const existing = db
        .prepare('SELECT id FROM users WHERE username = ? OR (email IS NOT NULL AND email = ?) OR (phone IS NOT NULL AND phone = ?)')
        .get(cleanUsername, email?.trim() || null, phone?.trim() || null);
      if (existing) {
        return res.status(409).json({ error: 'Username, email, or phone is already registered.' });
      }

      const verificationCode = String(Math.floor(100000 + Math.random() * 900000));
      const passwordHash = hashPassword(password);
      const result = db
        .prepare(`
          INSERT INTO users (username, display_name, email, phone, password_hash, bio, avatar_url, is_verified, verification_code)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        `)
        .run(
          cleanUsername,
          (displayName || cleanUsername).trim(),
          email?.trim() || null,
          phone?.trim() || null,
          passwordHash,
          (bio || 'Sharing my world on VYGRAM.').trim(),
          '/src/assets/images/avatar_aria_chen_1796619236546.jpg',
          verificationCode
        );

      const userId = Number(result.lastInsertRowid);
      // Auto-follow starter creators so Home Feed is rich immediately
      const starters = db.prepare('SELECT id FROM users WHERE id != ? LIMIT 3').all(userId) as Array<{ id: number }>;
      const followStmt = db.prepare(`INSERT OR IGNORE INTO follows (follower_id, following_id, status) VALUES (?, ?, 'accepted')`);
      for (const s of starters) {
        followStmt.run(userId, s.id);
      }

      res.status(201).json({
        userId,
        username: cleanUsername,
        verificationRequired: true,
        demoVerificationCode: verificationCode,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Signup failed' });
    }
  });

  router.post('/auth/verify', (req, res) => {
    const { username, code } = req.body as { username: string; code: string };
    const user = db
      .prepare('SELECT * FROM users WHERE username = ? OR email = ? OR phone = ?')
      .get(username?.trim(), username?.trim(), username?.trim()) as any;
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    if (user.verification_code !== code?.trim()) {
      return res.status(400).json({ error: 'Invalid verification code.' });
    }
    db.prepare('UPDATE users SET is_verified = 1, verification_code = NULL WHERE id = ?').run(user.id);
    const token = createSession(user.id);
    const safeUser = db
      .prepare('SELECT id, username, display_name, email, phone, bio, avatar_url, website, is_verified, is_private, safe_mode, role, creator_status, wallet_balance_cents, seed_follower_boost FROM users WHERE id = ?')
      .get(user.id);
    res.json({ token, user: safeUser });
  });

  router.post('/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier: string; password: string };
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Please enter your credentials.' });
    }
    const clean = identifier.trim().toLowerCase();
    const user = db
      .prepare('SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ? OR phone = ?')
      .get(clean, clean, identifier.trim()) as any;

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please try again.' });
    }
    if (user.is_banned) {
      return res.status(403).json({ error: 'This account has been suspended by moderation.' });
    }
    const token = createSession(user.id);
    const safeUser = db
      .prepare('SELECT id, username, display_name, email, phone, bio, avatar_url, website, is_verified, is_private, safe_mode, role, creator_status, wallet_balance_cents, seed_follower_boost FROM users WHERE id = ?')
      .get(user.id);
    res.json({ token, user: safeUser });
  });

  router.post('/auth/recover', (req, res) => {
    const { identifier } = req.body as { identifier: string };
    const clean = (identifier || '').trim().toLowerCase();
    const user = db
      .prepare('SELECT id, username FROM users WHERE lower(username) = ? OR lower(email) = ? OR phone = ?')
      .get(clean, clean, (identifier || '').trim()) as { id: number; username: string } | undefined;
    if (!user) {
      return res.status(404).json({ error: 'No matching account found.' });
    }
    const resetToken = crypto.randomBytes(3).toString('hex').toUpperCase();
    db.prepare(`UPDATE users SET reset_token = ?, reset_expires = datetime('now', '+30 minutes') WHERE id = ?`).run(
      resetToken,
      user.id
    );
    res.json({ message: 'Recovery code generated.', demoResetCode: resetToken, username: user.username });
  });

  router.post('/auth/reset', (req, res) => {
    const { identifier, code, newPassword } = req.body as { identifier: string; code: string; newPassword: string };
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const clean = (identifier || '').trim().toLowerCase();
    const user = db
      .prepare(`SELECT id FROM users WHERE (lower(username) = ? OR lower(email) = ? OR phone = ?) AND reset_token = ? AND reset_expires > datetime('now')`)
      .get(clean, clean, (identifier || '').trim(), (code || '').trim().toUpperCase()) as { id: number } | undefined;
    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired recovery code.' });
    }
    db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?').run(
      hashPassword(newPassword),
      user.id
    );
    res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  router.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
    if (req.authToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const followerCount = getFollowerCount(user.id);
    const followingRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM follows WHERE follower_id = ? AND status = 'accepted'`)
      .get(user.id) as { cnt: number };
    const unreadNotifRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
      .get(user.id) as { cnt: number };
    const unreadMsgRow = db
      .prepare(`
        SELECT COUNT(*) as cnt FROM messages m
        JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
        WHERE cm.user_id = ? AND m.sender_id != ? AND m.is_read = 0
      `)
      .get(user.id, user.id) as { cnt: number };

    res.json({
      ...user,
      followers_count: followerCount,
      following_count: followingRow.cnt,
      unread_notifications: unreadNotifRow.cnt,
      unread_messages: unreadMsgRow.cnt,
    });
  });

  // ================= MEDIA UPLOAD =================
  router.post('/upload', requireAuth, upload.single('file'), (req: AuthRequest, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No media file received.' });
    }
    res.json({
      url: `/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
      size: req.file.size,
    });
  });

  // ================= FEED & POSTS & REELS =================
  router.get('/feed', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const limit = Math.min(Number(req.query.limit) || 10, 30);
    const offset = Number(req.query.offset) || 0;

    const rows = db
      .prepare(`
        SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified, u.creator_status,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) as is_liked,
          EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) as is_saved,
          EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id AND f.status = 'accepted') as is_following
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE u.is_banned = 0
          AND p.is_flagged = 0
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND p.user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
          AND (
            p.user_id = ?
            OR u.is_private = 0
            OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id AND f.status = 'accepted')
          )
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(uid, uid, uid, uid, uid, uid, uid, limit, offset);

    res.json(rows);
  });

  router.get('/reels', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const sort = req.query.sort === 'trending' ? 'p.views_count DESC' : 'p.created_at DESC';
    const rows = db
      .prepare(`
        SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified, u.creator_status,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) as is_liked,
          EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) as is_saved,
          EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id AND f.status = 'accepted') as is_following
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE p.type IN ('reel', 'video')
          AND u.is_banned = 0
          AND p.is_flagged = 0
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        ORDER BY ${sort}, p.id DESC
      `)
      .all(uid, uid, uid, uid);
    res.json(rows);
  });

  router.post('/posts', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { type, mediaUrl, thumbnailUrl, caption, hashtags, location, audioTitle, durationSec } = req.body as Record<string, any>;
    if (!mediaUrl) {
      return res.status(400).json({ error: 'Media is required to publish.' });
    }
    if (containsSpam(caption || '')) {
      return res.status(400).json({ error: 'Post blocked by automated spam and safety filter.' });
    }
    const postType = ['photo', 'video', 'reel'].includes(type) ? type : 'photo';
    const result = db
      .prepare(`
        INSERT INTO posts (user_id, type, media_url, thumbnail_url, caption, hashtags, location, audio_title, duration_sec)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        uid,
        postType,
        mediaUrl,
        thumbnailUrl || mediaUrl,
        (caption || '').trim(),
        (hashtags || '').trim(),
        (location || '').trim(),
        (audioTitle || 'Original Audio').trim(),
        Number(durationSec) || 15
      );
    const newId = Number(result.lastInsertRowid);
    const created = db
      .prepare(`
        SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified, u.creator_status,
          0 as likes_count, 0 as comments_count, 0 as is_liked, 0 as is_saved, 0 as is_following
        FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
      `)
      .get(newId);
    res.status(201).json(created);
  });

  router.post('/posts/:id/view', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    db.prepare('UPDATE posts SET views_count = views_count + 1 WHERE id = ?').run(postId);
    const row = db.prepare('SELECT views_count FROM posts WHERE id = ?').get(postId);
    res.json(row || { views_count: 0 });
  });

  router.post('/posts/:id/like', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const postId = Number(req.params.id);
    const existing = db.prepare('SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?').get(uid, postId);
    if (existing) {
      db.prepare('DELETE FROM likes WHERE user_id = ? AND post_id = ?').run(uid, postId);
    } else {
      db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)').run(uid, postId);
      const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(postId) as { user_id: number } | undefined;
      if (post) {
        createNotification(post.user_id, uid, 'like', postId, 'liked your post.');
      }
    }
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM likes WHERE post_id = ?').get(postId) as { cnt: number };
    res.json({ liked: !existing, likes_count: countRow.cnt });
  });

  router.post('/posts/:id/save', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const postId = Number(req.params.id);
    const existing = db.prepare('SELECT 1 FROM saves WHERE user_id = ? AND post_id = ?').get(uid, postId);
    if (existing) {
      db.prepare('DELETE FROM saves WHERE user_id = ? AND post_id = ?').run(uid, postId);
    } else {
      db.prepare('INSERT INTO saves (user_id, post_id) VALUES (?, ?)').run(uid, postId);
    }
    res.json({ saved: !existing });
  });

  router.get('/posts/:id/comments', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const rows = db
      .prepare(`
        SELECT c.*, u.username, u.display_name, u.avatar_url, u.is_verified
        FROM comments c
        JOIN users u ON u.id = c.user_id
        WHERE c.post_id = ?
        ORDER BY c.created_at ASC, c.id ASC
      `)
      .all(postId);
    res.json(rows);
  });

  router.post('/posts/:id/comments', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const postId = Number(req.params.id);
    const { body, parentId } = req.body as { body: string; parentId?: number };
    if (!body?.trim()) {
      return res.status(400).json({ error: 'Comment cannot be empty.' });
    }
    if (containsSpam(body)) {
      return res.status(400).json({ error: 'Comment flagged by spam protection.' });
    }
    const result = db
      .prepare('INSERT INTO comments (post_id, user_id, parent_id, body) VALUES (?, ?, ?, ?)')
      .run(postId, uid, parentId || null, body.trim());
    const commentId = Number(result.lastInsertRowid);
    const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(postId) as { user_id: number } | undefined;
    if (post) {
      createNotification(post.user_id, uid, 'comment', postId, `commented: "${body.trim().slice(0, 60)}"`);
    }
    // Check @mentions
    const mentions = body.match(/@([a-zA-Z0-9._]+)/g) || [];
    for (const m of mentions) {
      const target = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(m.slice(1).toLowerCase()) as
        | { id: number }
        | undefined;
      if (target) {
        createNotification(target.id, uid, 'mention', postId, `mentioned you in a comment.`);
      }
    }
    const created = db
      .prepare(`
        SELECT c.*, u.username, u.display_name, u.avatar_url, u.is_verified
        FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
      `)
      .get(commentId);
    res.status(201).json(created);
  });

  router.delete('/posts/:id', requireAuth, (req: AuthRequest, res) => {
    const postId = Number(req.params.id);
    const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(postId) as { user_id: number } | undefined;
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (post.user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    db.prepare('DELETE FROM posts WHERE id = ?').run(postId);
    res.json({ deleted: true });
  });

  // ================= STORIES =================
  router.get('/stories', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const rows = db
      .prepare(`
        SELECT s.*, u.username, u.display_name, u.avatar_url, u.is_verified
        FROM stories s
        JOIN users u ON u.id = s.user_id
        WHERE s.expires_at > datetime('now')
          AND u.is_banned = 0
          AND s.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
        ORDER BY CASE WHEN s.user_id = ? THEN 0 ELSE 1 END, s.created_at DESC
      `)
      .all(uid, uid);
    res.json(rows);
  });

  router.post('/stories', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { mediaUrl, mediaType, caption, highlightTitle } = req.body as Record<string, string>;
    if (!mediaUrl) return res.status(400).json({ error: 'Media is required.' });
    const result = db
      .prepare(`
        INSERT INTO stories (user_id, media_url, media_type, caption, highlight_title, expires_at)
        VALUES (?, ?, ?, ?, ?, datetime('now', '+24 hours'))
      `)
      .run(uid, mediaUrl, mediaType === 'video' ? 'video' : 'photo', (caption || '').trim(), highlightTitle?.trim() || null);
    const story = db
      .prepare(`
        SELECT s.*, u.username, u.display_name, u.avatar_url, u.is_verified
        FROM stories s JOIN users u ON u.id = s.user_id WHERE s.id = ?
      `)
      .get(Number(result.lastInsertRowid));
    res.status(201).json(story);
  });

  router.post('/stories/:id/react', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const storyId = Number(req.params.id);
    const { emoji, replyText } = req.body as { emoji?: string; replyText?: string };
    const story = db.prepare('SELECT user_id, caption FROM stories WHERE id = ?').get(storyId) as
      | { user_id: number; caption: string }
      | undefined;
    if (!story) return res.status(404).json({ error: 'Story expired or not found.' });

    db.prepare('INSERT INTO story_reactions (story_id, user_id, emoji, reply_text) VALUES (?, ?, ?, ?)').run(
      storyId,
      uid,
      emoji || '❤️',
      (replyText || '').trim()
    );

    if (story.user_id !== uid) {
      createNotification(
        story.user_id,
        uid,
        'like',
        storyId,
        replyText?.trim() ? `replied to your story: "${replyText.trim()}"` : `reacted ${emoji || '❤️'} to your story.`
      );
    }

    // If there is a replyText, also route into 1:1 DM conversation
    if (replyText?.trim() && story.user_id !== uid) {
      let conv = db
        .prepare(`
          SELECT c.id FROM conversations c
          JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
          JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
          WHERE c.is_group = 0
          LIMIT 1
        `)
        .get(uid, story.user_id) as { id: number } | undefined;
      if (!conv) {
        const createdConv = db.prepare('INSERT INTO conversations (is_group) VALUES (0)').run();
        const cid = Number(createdConv.lastInsertRowid);
        db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').run(cid, uid);
        db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').run(cid, story.user_id);
        conv = { id: cid };
      }
      const msgRes = db
        .prepare('INSERT INTO messages (conversation_id, sender_id, type, body) VALUES (?, ?, ?, ?)')
        .run(conv.id, uid, 'text', `Story reply: ${replyText.trim()}`);
      const msgRow = db
        .prepare('SELECT m.*, u.username as sender_username, u.avatar_url as sender_avatar FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
        .get(Number(msgRes.lastInsertRowid));
      pushToConversation(conv.id, 'chat:message', msgRow);
    }

    res.json({ ok: true });
  });

  router.post('/stories/:id/highlight', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const storyId = Number(req.params.id);
    const { title } = req.body as { title: string };
    db.prepare('UPDATE stories SET highlight_title = ? WHERE id = ? AND user_id = ?').run(
      (title || 'Highlights').trim(),
      storyId,
      uid
    );
    res.json({ ok: true });
  });

  // ================= EXPLORE & SEARCH =================
  router.get('/explore', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const q = ((req.query.q as string) || '').trim();
    const likeQ = `%${q}%`;

    const users = db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, u.is_verified, u.is_private,
          (u.seed_follower_boost + (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id AND f.status = 'accepted')) as followers_count,
          EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id AND f.status = 'accepted') as is_following,
          EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id AND f.status = 'pending') as is_requested
        FROM users u
        WHERE u.is_banned = 0
          AND u.id != ?
          AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND (? = '' OR u.username LIKE ? OR u.display_name LIKE ?)
        ORDER BY followers_count DESC
        LIMIT 12
      `)
      .all(uid, uid, uid, uid, q, likeQ, likeQ);

    const posts = db
      .prepare(`
        SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) as is_liked,
          EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) as is_saved
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE u.is_banned = 0
          AND p.is_flagged = 0
          AND u.is_private = 0
          AND p.user_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)
          AND (? = '' OR p.caption LIKE ? OR p.hashtags LIKE ? OR p.location LIKE ?)
        ORDER BY (likes_count * 5 + p.views_count) DESC, p.created_at DESC
        LIMIT 24
      `)
      .all(uid, uid, uid, q, likeQ, likeQ, likeQ);

    // Extract trending hashtags
    const allTagsRows = db.prepare('SELECT hashtags FROM posts WHERE is_flagged = 0').all() as Array<{ hashtags: string }>;
    const tagMap = new Map<string, number>();
    for (const row of allTagsRows) {
      const matches = row.hashtags.match(/#[a-zA-Z0-9_]+/g) || [];
      for (const t of matches) {
        const low = t.toLowerCase();
        tagMap.set(low, (tagMap.get(low) || 0) + 1);
      }
    }
    const hashtags = Array.from(tagMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));

    res.json({ users, posts, hashtags });
  });

  // ================= PROFILES, FOLLOWS, PRIVACY =================
  router.get('/users/:username', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const targetUsername = req.params.username.toLowerCase();
    const user = db
      .prepare(`
        SELECT id, username, display_name, bio, avatar_url, website, is_verified, is_private, role, creator_status, seed_follower_boost, created_at
        FROM users WHERE lower(username) = ? AND is_banned = 0
      `)
      .get(targetUsername) as any;

    if (!user) return res.status(404).json({ error: 'User not found.' });

    const isBlocked = !!db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(uid, user.id);
    const followRow = db
      .prepare('SELECT status FROM follows WHERE follower_id = ? AND following_id = ?')
      .get(uid, user.id) as { status: string } | undefined;

    const followersCount = getFollowerCount(user.id);
    const followingCount = (
      db.prepare(`SELECT COUNT(*) as cnt FROM follows WHERE follower_id = ? AND status = 'accepted'`).get(user.id) as {
        cnt: number;
      }
    ).cnt;

    const canViewContent = user.id === uid || user.is_private === 0 || followRow?.status === 'accepted';

    const posts = canViewContent
      ? db
          .prepare(`
            SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified,
              (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
              (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) as is_liked,
              EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) as is_saved
            FROM posts p JOIN users u ON u.id = p.user_id
            WHERE p.user_id = ? AND p.is_flagged = 0
            ORDER BY p.created_at DESC
          `)
          .all(uid, uid, user.id)
      : [];

    const saved =
      user.id === uid
        ? db
            .prepare(`
              SELECT p.*, u.username, u.display_name, u.avatar_url, u.is_verified,
                (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
                (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
                EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) as is_liked,
                1 as is_saved
              FROM saves s
              JOIN posts p ON p.id = s.post_id
              JOIN users u ON u.id = p.user_id
              WHERE s.user_id = ?
              ORDER BY s.created_at DESC
            `)
            .all(uid, uid)
        : [];

    const highlights = canViewContent
      ? db
          .prepare(`
            SELECT id, media_url, media_type, caption, highlight_title, created_at
            FROM stories
            WHERE user_id = ? AND highlight_title IS NOT NULL
            ORDER BY created_at DESC
          `)
          .all(user.id)
      : [];

    res.json({
      ...user,
      followers_count: followersCount,
      following_count: followingCount,
      follow_status: followRow?.status || 'none',
      is_blocked: isBlocked,
      can_view_content: canViewContent,
      posts,
      saved,
      highlights,
    });
  });

  router.patch('/users/me', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { displayName, bio, website, avatarUrl, isPrivate, safeMode } = req.body as Record<string, any>;
    db.prepare(`
      UPDATE users SET
        display_name = COALESCE(?, display_name),
        bio = COALESCE(?, bio),
        website = COALESCE(?, website),
        avatar_url = COALESCE(?, avatar_url),
        is_private = COALESCE(?, is_private),
        safe_mode = COALESCE(?, safe_mode)
      WHERE id = ?
    `).run(
      displayName !== undefined ? String(displayName).trim() : null,
      bio !== undefined ? String(bio).trim() : null,
      website !== undefined ? String(website).trim() : null,
      avatarUrl !== undefined ? String(avatarUrl).trim() : null,
      typeof isPrivate === 'boolean' ? (isPrivate ? 1 : 0) : null,
      typeof safeMode === 'boolean' ? (safeMode ? 1 : 0) : null,
      uid
    );
    const updated = db
      .prepare('SELECT id, username, display_name, email, phone, bio, avatar_url, website, is_verified, is_private, safe_mode, role, creator_status, wallet_balance_cents, seed_follower_boost FROM users WHERE id = ?')
      .get(uid);
    res.json(updated);
  });

  router.post('/users/:id/follow', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const targetId = Number(req.params.id);
    if (uid === targetId) return res.status(400).json({ error: 'Cannot follow yourself.' });
    const target = db.prepare('SELECT id, is_private FROM users WHERE id = ?').get(targetId) as
      | { id: number; is_private: number }
      | undefined;
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const existing = db.prepare('SELECT status FROM follows WHERE follower_id = ? AND following_id = ?').get(uid, targetId) as
      | { status: string }
      | undefined;

    if (existing) {
      db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(uid, targetId);
      return res.json({ status: 'none', followers_count: getFollowerCount(targetId) });
    }

    const newStatus = target.is_private ? 'pending' : 'accepted';
    db.prepare('INSERT INTO follows (follower_id, following_id, status) VALUES (?, ?, ?)').run(uid, targetId, newStatus);
    createNotification(
      targetId,
      uid,
      newStatus === 'pending' ? 'follow_request' : 'follow',
      uid,
      newStatus === 'pending' ? 'requested to follow your private account.' : 'started following you.'
    );
    res.json({ status: newStatus, followers_count: getFollowerCount(targetId) });
  });

  router.get('/follow-requests', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const rows = db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, f.created_at
        FROM follows f
        JOIN users u ON u.id = f.follower_id
        WHERE f.following_id = ? AND f.status = 'pending'
        ORDER BY f.created_at DESC
      `)
      .all(uid);
    res.json(rows);
  });

  router.post('/follow-requests/:followerId/respond', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const followerId = Number(req.params.followerId);
    const { action } = req.body as { action: 'accept' | 'decline' };
    if (action === 'accept') {
      db.prepare(`UPDATE follows SET status = 'accepted' WHERE follower_id = ? AND following_id = ?`).run(followerId, uid);
      createNotification(followerId, uid, 'follow', uid, 'accepted your follow request.');
    } else {
      db.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`).run(followerId, uid);
    }
    res.json({ ok: true });
  });

  router.post('/users/:id/block', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const targetId = Number(req.params.id);
    if (uid === targetId) return res.status(400).json({ error: 'Invalid action.' });
    const existing = db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(uid, targetId);
    if (existing) {
      db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(uid, targetId);
      return res.json({ blocked: false });
    }
    db.prepare('INSERT INTO blocks (blocker_id, blocked_id) VALUES (?, ?)').run(uid, targetId);
    db.prepare('DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)').run(
      uid,
      targetId,
      targetId,
      uid
    );
    res.json({ blocked: true });
  });

  router.get('/blocks', requireAuth, (req: AuthRequest, res) => {
    const rows = db
      .prepare(`
        SELECT u.id, u.username, u.display_name, u.avatar_url
        FROM blocks b JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = ?
      `)
      .all(req.user!.id);
    res.json(rows);
  });

  router.post('/reports', requireAuth, (req: AuthRequest, res) => {
    const { targetType, targetId, reason } = req.body as { targetType: string; targetId: number; reason: string };
    if (!reason?.trim()) return res.status(400).json({ error: 'Please specify a reason.' });
    db.prepare('INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)').run(
      req.user!.id,
      targetType || 'post',
      Number(targetId),
      reason.trim()
    );
    res.status(201).json({ ok: true });
  });

  // ================= REAL-TIME CHAT & MESSAGING =================
  router.get('/conversations', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const convs = db
      .prepare(`
        SELECT c.id, c.name, c.is_group, c.created_at
        FROM conversations c
        JOIN conversation_members cm ON cm.conversation_id = c.id
        WHERE cm.user_id = ?
        ORDER BY c.id DESC
      `)
      .all(uid) as Array<{ id: number; name: string | null; is_group: number; created_at: string }>;

    const enriched = convs.map((c) => {
      const members = db
        .prepare(`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified
          FROM conversation_members cm JOIN users u ON u.id = cm.user_id
          WHERE cm.conversation_id = ?
        `)
        .all(c.id);
      const lastMessage = db
        .prepare(`
          SELECT m.*, u.username as sender_username
          FROM messages m JOIN users u ON u.id = m.sender_id
          WHERE m.conversation_id = ?
          ORDER BY m.created_at DESC, m.id DESC LIMIT 1
        `)
        .get(c.id);
      const unread = db
        .prepare('SELECT COUNT(*) as cnt FROM messages WHERE conversation_id = ? AND sender_id != ? AND is_read = 0')
        .get(c.id, uid) as { cnt: number };
      return { ...c, members, lastMessage, unreadCount: unread.cnt };
    });

    res.json(enriched);
  });

  router.post('/conversations', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { memberIds, name, isGroup } = req.body as { memberIds: number[]; name?: string; isGroup?: boolean };
    const uniqueIds = Array.from(new Set([uid, ...(memberIds || []).map(Number)]));
    if (uniqueIds.length < 2) {
      return res.status(400).json({ error: 'Select at least one recipient.' });
    }

    if (!isGroup && uniqueIds.length === 2) {
      const otherId = uniqueIds.find((id) => id !== uid)!;
      const existing = db
        .prepare(`
          SELECT c.id FROM conversations c
          JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
          JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
          WHERE c.is_group = 0
          LIMIT 1
        `)
        .get(uid, otherId) as { id: number } | undefined;
      if (existing) {
        return res.json({ id: existing.id });
      }
    }

    const result = db.prepare('INSERT INTO conversations (name, is_group) VALUES (?, ?)').run(
      isGroup ? (name || 'New Group').trim() : null,
      isGroup ? 1 : 0
    );
    const convId = Number(result.lastInsertRowid);
    const ins = db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)');
    for (const id of uniqueIds) {
      ins.run(convId, id);
    }
    res.status(201).json({ id: convId });
  });

  router.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const convId = Number(req.params.id);
    const member = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').get(convId, uid);
    if (!member) return res.status(403).json({ error: 'Not a member of this conversation.' });

    // Mark incoming messages read & broadcast read receipt
    const updated = db
      .prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0')
      .run(convId, uid);
    if (updated.changes > 0) {
      pushToConversation(convId, 'chat:read', { conversationId: convId, readerId: uid });
    }

    const messages = db
      .prepare(`
        SELECT m.*, u.username as sender_username, u.display_name as sender_name, u.avatar_url as sender_avatar
        FROM messages m JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ?
        ORDER BY m.created_at ASC, m.id ASC
      `)
      .all(convId);

    res.json(messages);
  });

  router.post('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const convId = Number(req.params.id);
    const member = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').get(convId, uid);
    if (!member) return res.status(403).json({ error: 'Access denied.' });

    const { type, body, mediaUrl } = req.body as { type?: string; body?: string; mediaUrl?: string };
    const msgType = ['text', 'photo', 'video', 'voice'].includes(type || '') ? type! : 'text';
    if (msgType === 'text' && !body?.trim()) {
      return res.status(400).json({ error: 'Message text required.' });
    }

    const result = db
      .prepare('INSERT INTO messages (conversation_id, sender_id, type, body, media_url) VALUES (?, ?, ?, ?, ?)')
      .run(convId, uid, msgType, (body || '').trim(), mediaUrl || '');
    const msgId = Number(result.lastInsertRowid);
    const msgRow = db
      .prepare(`
        SELECT m.*, u.username as sender_username, u.display_name as sender_name, u.avatar_url as sender_avatar
        FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?
      `)
      .get(msgId);

    pushToConversation(convId, 'chat:message', msgRow);

    const recipients = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .all(convId, uid) as Array<{ user_id: number }>;
    for (const r of recipients) {
      createNotification(
        r.user_id,
        uid,
        'message',
        convId,
        msgType === 'text' ? `sent a message: "${(body || '').trim().slice(0, 40)}"` : `sent a ${msgType} message.`
      );
    }

    res.status(201).json(msgRow);
  });

  router.post('/messages/:id/react', requireAuth, (req: AuthRequest, res) => {
    const msgId = Number(req.params.id);
    const { emoji } = req.body as { emoji: string };
    const msg = db.prepare('SELECT id, conversation_id, reactions_json FROM messages WHERE id = ?').get(msgId) as
      | { id: number; conversation_id: number; reactions_json: string }
      | undefined;
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    const reactions = JSON.parse(msg.reactions_json || '{}') as Record<string, number>;
    reactions[emoji] = (reactions[emoji] || 0) + 1;
    const updatedJson = JSON.stringify(reactions);
    db.prepare('UPDATE messages SET reactions_json = ? WHERE id = ?').run(updatedJson, msgId);
    pushToConversation(msg.conversation_id, 'chat:reaction', { messageId: msgId, reactions_json: updatedJson });
    res.json({ id: msgId, reactions_json: updatedJson });
  });

  // ================= NOTIFICATIONS =================
  router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
    const rows = db
      .prepare(`
        SELECT n.*, u.username as actor_username, u.display_name as actor_name, u.avatar_url as actor_avatar
        FROM notifications n
        LEFT JOIN users u ON u.id = n.actor_id
        WHERE n.user_id = ?
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT 50
      `)
      .all(req.user!.id);
    res.json(rows);
  });

  router.post('/notifications/read', requireAuth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ================= CREATOR MONETIZATION & EARNINGS =================
  router.get('/creator/dashboard', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const followerCount = getFollowerCount(uid);
    const postsStats = db
      .prepare(`
        SELECT COUNT(*) as total_posts,
          COALESCE(SUM(views_count), 0) as total_views,
          (SELECT COUNT(*) FROM likes l JOIN posts p2 ON p2.id = l.post_id WHERE p2.user_id = ?) as total_likes
        FROM posts WHERE user_id = ?
      `)
      .get(uid, uid) as { total_posts: number; total_views: number; total_likes: number };

    const reelsAnalytics = db
      .prepare(`
        SELECT p.id, p.caption, p.thumbnail_url, p.views_count, p.duration_sec, p.created_at,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count
        FROM posts p WHERE p.user_id = ? AND p.type IN ('reel', 'video')
        ORDER BY p.views_count DESC
      `)
      .all(uid);

    const application = db
      .prepare('SELECT * FROM creator_applications WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(uid);

    const transactions = db
      .prepare(`
        SELECT t.*, u.username as from_username
        FROM creator_transactions t
        LEFT JOIN users u ON u.id = t.from_user_id
        WHERE t.user_id = ?
        ORDER BY t.created_at DESC, t.id DESC
      `)
      .all(uid);

    const eligible = followerCount >= 100;
    const engagementRate =
      postsStats.total_views > 0 ? Number(((postsStats.total_likes / postsStats.total_views) * 100).toFixed(2)) : 4.2;

    res.json({
      followerCount,
      minFollowersRequired: 100,
      eligible,
      creatorStatus: req.user!.creator_status,
      walletBalanceCents: req.user!.wallet_balance_cents,
      totalPosts: postsStats.total_posts,
      totalViews: postsStats.total_views,
      totalLikes: postsStats.total_likes,
      engagementRate,
      fraudRiskLevel: 'low',
      application,
      transactions,
      reelsAnalytics,
    });
  });

  router.post('/creator/apply', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const followerCount = getFollowerCount(uid);
    if (followerCount < 100) {
      return res.status(400).json({ error: `Minimum 100 followers required. You currently have ${followerCount}.` });
    }
    const { portfolioNote, originalContentPledge } = req.body as { portfolioNote: string; originalContentPledge: boolean };
    if (!originalContentPledge) {
      return res.status(400).json({ error: 'You must confirm original content ownership.' });
    }

    const existing = db
      .prepare(`SELECT id FROM creator_applications WHERE user_id = ? AND status = 'pending'`)
      .get(uid);
    if (existing) {
      return res.status(409).json({ error: 'You already have a pending monetization review.' });
    }

    db.prepare(`
      INSERT INTO creator_applications (user_id, original_content_pledge, portfolio_note, follower_count_snapshot, engagement_score, fraud_risk_level, status)
      VALUES (?, 1, ?, ?, 8.9, 'low', 'pending')
    `).run(uid, (portfolioNote || 'Original visual creator on VYGRAM.').trim(), followerCount);

    db.prepare(`UPDATE users SET creator_status = 'pending' WHERE id = ?`).run(uid);
    createNotification(uid, null, 'creator', null, 'Your Creator Monetization application has been submitted for admin review.');
    res.status(201).json({ status: 'pending' });
  });

  router.post('/creator/gift', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { recipientUserId, giftName, amountCents, postId } = req.body as {
      recipientUserId: number;
      giftName: string;
      amountCents: number;
      postId?: number;
    };
    const cents = Math.max(99, Math.min(Number(amountCents) || 199, 9999));
    if (recipientUserId === uid) {
      return res.status(400).json({ error: 'Cannot send a digital gift to yourself.' });
    }
    const recipient = db.prepare('SELECT id, username FROM users WHERE id = ?').get(recipientUserId) as
      | { id: number; username: string }
      | undefined;
    if (!recipient) return res.status(404).json({ error: 'Creator not found.' });

    db.prepare('UPDATE users SET wallet_balance_cents = wallet_balance_cents + ? WHERE id = ?').run(cents, recipientUserId);
    db.prepare(`
      INSERT INTO creator_transactions (user_id, from_user_id, type, amount_cents, description, status)
      VALUES (?, ?, 'gift', ?, ?, 'completed')
    `).run(recipientUserId, uid, cents, `${giftName || 'Starlight'} Digital Gift from @${req.user!.username}`);

    createNotification(
      recipientUserId,
      uid,
      'gift',
      postId || null,
      `sent you a ${giftName || 'Starlight'} Gift ($${(cents / 100).toFixed(2)}).`
    );

    res.json({ ok: true });
  });

  router.post('/creator/payout', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const { amountCents, method } = req.body as { amountCents: number; method?: string };
    const user = db.prepare('SELECT wallet_balance_cents, creator_status FROM users WHERE id = ?').get(uid) as {
      wallet_balance_cents: number;
      creator_status: string;
    };
    if (user.creator_status !== 'approved') {
      return res.status(403).json({ error: 'Creator monetization approval required before requesting payouts.' });
    }
    const cents = Number(amountCents) || 0;
    if (cents < 1000 || cents > user.wallet_balance_cents) {
      return res.status(400).json({ error: 'Minimum payout is $10.00 and cannot exceed your wallet balance.' });
    }

    db.prepare('UPDATE users SET wallet_balance_cents = wallet_balance_cents - ? WHERE id = ?').run(cents, uid);
    db.prepare(`
      INSERT INTO creator_transactions (user_id, type, amount_cents, description, status)
      VALUES (?, 'payout', ?, ?, 'completed')
    `).run(uid, -cents, `Payout via ${method || 'Direct Bank Transfer'}`);

    res.json({ newBalanceCents: user.wallet_balance_cents - cents });
  });

  // ================= ADMIN PANEL =================
  router.get('/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const stats = {
      totalUsers: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
      totalPosts: (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE type = 'photo'`).get() as { c: number }).c,
      totalReels: (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE type IN ('reel', 'video')`).get() as { c: number }).c,
      openReports: (db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status = 'open'`).get() as { c: number }).c,
      pendingMonetization: (db.prepare(`SELECT COUNT(*) as c FROM creator_applications WHERE status = 'pending'`).get() as { c: number }).c,
      totalPayoutVolumeCents: (
        db.prepare(`SELECT COALESCE(SUM(ABS(amount_cents)), 0) as s FROM creator_transactions`).get() as { s: number }
      ).s,
    };

    const users = db
      .prepare(`
        SELECT id, username, display_name, email, role, is_verified, is_banned, creator_status, wallet_balance_cents,
          (seed_follower_boost + (SELECT COUNT(*) FROM follows f WHERE f.following_id = users.id AND f.status = 'accepted')) as followers_count,
          created_at
        FROM users ORDER BY id ASC
      `)
      .all();

    const posts = db
      .prepare(`
        SELECT p.*, u.username, u.display_name,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) as likes_count
        FROM posts p JOIN users u ON u.id = p.user_id
        ORDER BY p.created_at DESC
      `)
      .all();

    const reports = db
      .prepare(`
        SELECT r.*, u.username as reporter_username
        FROM reports r JOIN users u ON u.id = r.reporter_id
        ORDER BY r.created_at DESC
      `)
      .all();

    const applications = db
      .prepare(`
        SELECT ca.*, u.username, u.display_name, u.avatar_url
        FROM creator_applications ca JOIN users u ON u.id = ca.user_id
        ORDER BY ca.created_at DESC
      `)
      .all();

    const payments = db
      .prepare(`
        SELECT t.*, u.username as recipient_username, f.username as from_username
        FROM creator_transactions t
        JOIN users u ON u.id = t.user_id
        LEFT JOIN users f ON f.id = t.from_user_id
        ORDER BY t.created_at DESC
      `)
      .all();

    res.json({ stats, users, posts, reports, applications, payments });
  });

  router.post('/admin/users/:id/action', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const targetId = Number(req.params.id);
    const { action } = req.body as { action: 'verify' | 'unverify' | 'ban' | 'unban' | 'make_admin' };
    if (action === 'verify') db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(targetId);
    if (action === 'unverify') db.prepare('UPDATE users SET is_verified = 0 WHERE id = ?').run(targetId);
    if (action === 'ban') db.prepare('UPDATE users SET is_banned = 1 WHERE id = ?').run(targetId);
    if (action === 'unban') db.prepare('UPDATE users SET is_banned = 0 WHERE id = ?').run(targetId);
    if (action === 'make_admin') db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(targetId);
    res.json({ ok: true });
  });

  router.post('/admin/posts/:id/action', requireAuth, requireAdmin, (req, res) => {
    const postId = Number(req.params.id);
    const { action } = req.body as { action: 'flag' | 'unflag' | 'delete' };
    if (action === 'flag') db.prepare('UPDATE posts SET is_flagged = 1 WHERE id = ?').run(postId);
    if (action === 'unflag') db.prepare('UPDATE posts SET is_flagged = 0 WHERE id = ?').run(postId);
    if (action === 'delete') db.prepare('DELETE FROM posts WHERE id = ?').run(postId);
    res.json({ ok: true });
  });

  router.post('/admin/reports/:id/action', requireAuth, requireAdmin, (req, res) => {
    const reportId = Number(req.params.id);
    const { status } = req.body as { status: 'resolved' | 'dismissed' };
    db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(status, reportId);
    res.json({ ok: true });
  });

  router.post('/admin/monetization/:id/review', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const appId = Number(req.params.id);
    const { decision, reviewNote } = req.body as { decision: 'approved' | 'rejected'; reviewNote?: string };
    const application = db.prepare('SELECT user_id FROM creator_applications WHERE id = ?').get(appId) as
      | { user_id: number }
      | undefined;
    if (!application) return res.status(404).json({ error: 'Application not found.' });

    db.prepare(`
      UPDATE creator_applications SET status = ?, reviewed_by = ?, review_note = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(decision, req.user!.id, (reviewNote || '').trim(), appId);

    db.prepare('UPDATE users SET creator_status = ?, role = CASE WHEN ? = \'approved\' AND role = \'user\' THEN \'creator\' ELSE role END WHERE id = ?').run(
      decision,
      decision,
      application.user_id
    );

    createNotification(
      application.user_id,
      req.user!.id,
      'creator',
      appId,
      decision === 'approved'
        ? 'Congratulations! Your VYGRAM Creator Monetization application has been approved.'
        : `Your monetization application was not approved: ${reviewNote || 'Review content originality guidelines.'}`
    );

    res.json({ ok: true });
  });

  app.use('/api', router);
}
