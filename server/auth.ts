import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  bio: string;
  avatar_url: string;
  website: string;
  is_verified: number;
  is_private: number;
  safe_mode: number;
  role: string;
  is_banned: number;
  creator_status: string;
  wallet_balance_cents: number;
  seed_follower_boost: number;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(`
    INSERT INTO sessions (token, user_id, expires_at)
    VALUES (?, ?, datetime('now', '+14 days'))
  `).run(token, userId);
  return token;
}

export function getUserByToken(token: string): AuthUser | null {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.email, u.phone, u.bio, u.avatar_url,
           u.website, u.is_verified, u.is_private, u.safe_mode, u.role, u.is_banned,
           u.creator_status, u.wallet_balance_cents, u.seed_follower_boost
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(token) as AuthUser | undefined;
  return row ?? null;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = header.slice(7).trim();
  const user = getUserByToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
  if (user.is_banned) {
    return res.status(403).json({ error: 'Account suspended for policy review' });
  }
  req.user = user;
  req.authToken = token;
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required' });
  }
  next();
}
