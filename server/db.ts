import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'vygram.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      is_verified INTEGER NOT NULL DEFAULT 0,
      is_private INTEGER NOT NULL DEFAULT 0,
      safe_mode INTEGER NOT NULL DEFAULT 1,
      role TEXT NOT NULL DEFAULT 'user',
      is_banned INTEGER NOT NULL DEFAULT 0,
      creator_status TEXT NOT NULL DEFAULT 'none',
      wallet_balance_cents INTEGER NOT NULL DEFAULT 0,
      seed_follower_boost INTEGER NOT NULL DEFAULT 0,
      verification_code TEXT,
      reset_token TEXT,
      reset_expires TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'accepted',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'photo',
      media_url TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      audio_title TEXT NOT NULL DEFAULT 'Original Audio',
      views_count INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 18,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS likes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, post_id)
    );

    CREATE TABLE IF NOT EXISTS saves (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, post_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      media_url TEXT NOT NULL,
      media_type TEXT NOT NULL DEFAULT 'photo',
      caption TEXT NOT NULL DEFAULT '',
      highlight_title TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS story_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL DEFAULT '❤️',
      reply_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      is_group INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'text',
      body TEXT NOT NULL DEFAULT '',
      media_url TEXT NOT NULL DEFAULT '',
      reactions_json TEXT NOT NULL DEFAULT '{}',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      entity_id INTEGER,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS creator_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      original_content_pledge INTEGER NOT NULL DEFAULT 1,
      portfolio_note TEXT NOT NULL,
      follower_count_snapshot INTEGER NOT NULL DEFAULT 0,
      engagement_score REAL NOT NULL DEFAULT 0,
      fraud_risk_level TEXT NOT NULL DEFAULT 'low',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by INTEGER REFERENCES users(id),
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS creator_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt === 0) {
    seedInitialData();
  }
}

function seedInitialData() {
  const demoPass = hashPassword('Vygram2026!');

  const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, email, phone, password_hash, bio, avatar_url, website, is_verified, is_private, role, creator_status, wallet_balance_cents, seed_follower_boost)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 1: Aria Chen (Creator approved, 148+ followers)
  const aria = insertUser.run(
    'aria.chen',
    'Aria Chen',
    'aria@vygram.app',
    '+14155550101',
    demoPass,
    'Documentary street photographer · Tokyo & San Francisco · Leica M11 & vertical cinema.',
    '/src/assets/images/avatar_aria_chen_1796619236546.jpg',
    'ariachen.studio',
    1,
    0,
    'creator',
    'approved',
    48650,
    142
  );
  const ariaId = Number(aria.lastInsertRowid);

  // 2: Marcus Vance (Filmmaker, 118+ followers, eligible to apply)
  const marcus = insertUser.run(
    'marcus.vance',
    'Marcus Vance',
    'marcus@vygram.app',
    '+14155550102',
    demoPass,
    'Director & cinematographer · Architectural light, nocturnal soundscapes, 9:16 essays.',
    '/src/assets/images/avatar_marcus_vance_1796619236848.jpg',
    'vancefilms.co',
    1,
    0,
    'user',
    'none',
    1200,
    114
  );
  const marcusId = Number(marcus.lastInsertRowid);

  // 3: Elena Rostova (Architect, private account option demo or public)
  const elena = insertUser.run(
    'elena.rostova',
    'Elena Rostova',
    'elena@vygram.app',
    '+14155550103',
    demoPass,
    'Spatial architect & brutalist interiors · Milan · Exploring concrete, travertine & daylight.',
    '/src/assets/images/avatar_elena_rostova_1796619237210.jpg',
    'rostova.design',
    1,
    1,
    'creator',
    'pending',
    3500,
    105
  );
  const elenaId = Number(elena.lastInsertRowid);

  // 4: Kaito Sato (Emerging creator, 64 followers)
  const kaito = insertUser.run(
    'kaito.sato',
    'Kaito Sato',
    'kaito@vygram.app',
    '+14155550104',
    demoPass,
    'Alpine trail runner & blue-hour visualist · Chamonix & Hokkaido.',
    '/src/assets/images/reel_alpine_dawn_1796619238900.jpg',
    '',
    0,
    0,
    'user',
    'none',
    0,
    64
  );
  const kaitoId = Number(kaito.lastInsertRowid);

  // 5: Admin
  const admin = insertUser.run(
    'vygram.admin',
    'VYGRAM Operations',
    'admin@vygram.app',
    '+14155550199',
    demoPass,
    'Platform Trust, Safety, and Creator Monetization Operations.',
    '/src/assets/images/post_brutalist_studio_1796619238195.jpg',
    'vygram.app',
    1,
    0,
    'admin',
    'approved',
    0,
    980
  );
  const adminId = Number(admin.lastInsertRowid);

  // Follows
  const insertFollow = db.prepare(`INSERT OR IGNORE INTO follows (follower_id, following_id, status) VALUES (?, ?, ?)`);
  insertFollow.run(ariaId, marcusId, 'accepted');
  insertFollow.run(ariaId, elenaId, 'accepted');
  insertFollow.run(ariaId, kaitoId, 'accepted');
  insertFollow.run(marcusId, ariaId, 'accepted');
  insertFollow.run(marcusId, elenaId, 'pending'); // pending follow request for Elena
  insertFollow.run(kaitoId, ariaId, 'accepted');
  insertFollow.run(elenaId, ariaId, 'accepted');
  insertFollow.run(adminId, ariaId, 'accepted');

  // Posts & Reels
  const insertPost = db.prepare(`
    INSERT INTO posts (user_id, type, media_url, thumbnail_url, caption, hashtags, location, audio_title, views_count, duration_sec, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);

  const p1 = insertPost.run(
    ariaId,
    'photo',
    '/src/assets/images/post_tokyo_rain_1796619237578.jpg',
    '/src/assets/images/post_tokyo_rain_1796619237578.jpg',
    'Shibuya crossing right after a twilight downpour. Every reflection on the wet asphalt carries cobalt and violet light.',
    '#tokyo #streetphotography #leica #shibuya #rain',
    'Shibuya, Tokyo',
    'Original Audio',
    3840,
    0,
    '-2 hours'
  );
  const p2 = insertPost.run(
    elenaId,
    'photo',
    '/src/assets/images/post_brutalist_studio_1796619238195.jpg',
    '/src/assets/images/post_brutalist_studio_1796619238195.jpg',
    '4:30 PM sun casting geometric grid shadows across cast concrete and travertine. Quiet space for reviewing new prints.',
    '#architecture #brutalism #milan #minimalism #interiors',
    'Porta Nuova, Milan',
    'Original Audio',
    2190,
    0,
    '-5 hours'
  );
  const p3 = insertPost.run(
    kaitoId,
    'reel',
    '/src/assets/images/reel_alpine_dawn_1796619238900.jpg',
    '/src/assets/images/reel_alpine_dawn_1796619238900.jpg',
    '04:52 AM above the sea of clouds at 3,400m. Twenty minutes of pure indigo before first sun hits the ridge.',
    '#alpine #bluehour #reels #adventure #cinematography',
    'Aiguille du Midi',
    'Kaito Sato · Blue Hour Ridge (Ambient)',
    19420,
    24,
    '-4 hours'
  );
  const p4 = insertPost.run(
    ariaId,
    'reel',
    '/src/assets/images/post_tokyo_rain_1796619237578.jpg',
    '/src/assets/images/post_tokyo_rain_1796619237578.jpg',
    'Tracking movement through Shibuya in 60fps. Neon geometry meets analog grain.',
    '#reels #tokyo #nightwalk #filmmaking',
    'Tokyo, Japan',
    'Aria Chen · Rain Over Shibuya',
    28150,
    19,
    '-9 hours'
  );
  const p5 = insertPost.run(
    marcusId,
    'reel',
    '/src/assets/images/post_brutalist_studio_1796619238195.jpg',
    '/src/assets/images/post_brutalist_studio_1796619238195.jpg',
    'Behind the scenes blocking natural window light for our short film monochrome sequence.',
    '#filmmaking #cinematography #lighting #studio #reels',
    'Brooklyn, New York',
    'Marcus Vance · Studio Score 04',
    14890,
    28,
    '-14 hours'
  );

  // Likes & Saves
  const insertLike = db.prepare(`INSERT OR IGNORE INTO likes (user_id, post_id) VALUES (?, ?)`);
  insertLike.run(marcusId, Number(p1.lastInsertRowid));
  insertLike.run(elenaId, Number(p1.lastInsertRowid));
  insertLike.run(kaitoId, Number(p1.lastInsertRowid));
  insertLike.run(ariaId, Number(p2.lastInsertRowid));
  insertLike.run(ariaId, Number(p3.lastInsertRowid));
  insertLike.run(marcusId, Number(p3.lastInsertRowid));

  db.prepare(`INSERT OR IGNORE INTO saves (user_id, post_id) VALUES (?, ?)`).run(ariaId, Number(p2.lastInsertRowid));

  // Comments & Replies
  const insertComment = db.prepare(`INSERT INTO comments (post_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, datetime('now', ?))`);
  const c1 = insertComment.run(Number(p1.lastInsertRowid), marcusId, null, 'The cobalt spill across the crosswalk lines is unreal. Shot on 35mm Summilux?', '-1 hour');
  insertComment.run(Number(p1.lastInsertRowid), ariaId, Number(c1.lastInsertRowid), 'Yes, 35mm Summilux wide open at f/1.4 right after the storm passed.', '-42 minutes');
  insertComment.run(Number(p3.lastInsertRowid), ariaId, null, 'Blue hour gradient on that ridge looks breathtaking.', '-2 hours');

  // Stories (expire in 24h) + Story Highlights
  const insertStory = db.prepare(`
    INSERT INTO stories (user_id, media_url, media_type, caption, highlight_title, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', '+22 hours'), datetime('now', '-2 hours'))
  `);
  insertStory.run(ariaId, '/src/assets/images/post_tokyo_rain_1796619237578.jpg', 'photo', 'Midnight rain test shots in Shibuya', 'Tokyo Nights', );
  insertStory.run(kaitoId, '/src/assets/images/reel_alpine_dawn_1796619238900.jpg', 'photo', 'Ridge camp above 3,400m before sunrise', 'Alpine 2026');
  insertStory.run(marcusId, '/src/assets/images/post_brutalist_studio_1796619238195.jpg', 'photo', 'Prepping anamorphic lenses in the loft', 'On Set');

  // Conversations (1:1 + Group)
  const insertConv = db.prepare(`INSERT INTO conversations (name, is_group) VALUES (?, ?)`);
  const conv1 = insertConv.run(null, 0);
  const conv1Id = Number(conv1.lastInsertRowid);
  const convGroup = insertConv.run('Visual Directors Collective', 1);
  const convGroupId = Number(convGroup.lastInsertRowid);

  const insertMember = db.prepare(`INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)`);
  insertMember.run(conv1Id, ariaId);
  insertMember.run(conv1Id, marcusId);
  insertMember.run(convGroupId, ariaId);
  insertMember.run(convGroupId, marcusId);
  insertMember.run(convGroupId, elenaId);
  insertMember.run(convGroupId, kaitoId);

  const insertMsg = db.prepare(`
    INSERT INTO messages (conversation_id, sender_id, type, body, media_url, reactions_json, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);
  insertMsg.run(conv1Id, marcusId, 'text', 'Hey Aria, loved the Shibuya wet-street frame. Are we still grading the Tokyo Reel tonight?', '', '{"❤️":1}', 1, '-45 minutes');
  insertMsg.run(conv1Id, ariaId, 'text', 'Yes! Uploading the 4K prores cut in 15 mins. Dropping a preview frame here.', '', '{}', 1, '-30 minutes');
  insertMsg.run(conv1Id, ariaId, 'photo', 'Wet asphalt color grade v2', '/src/assets/images/post_tokyo_rain_1796619237578.jpg', '{"🔥":1}', 0, '-20 minutes');
  insertMsg.run(convGroupId, elenaId, 'text', 'Welcome to the Visual Directors Collective. Share your blue-hour or studio lighting setups here.', '', '{}', 1, '-3 hours');
  insertMsg.run(convGroupId, kaitoId, 'text', 'Just posted the 3,400m alpine ridge Reel from Chamonix!', '', '{"👏":2}', 0, '-50 minutes');

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, actor_id, type, entity_id, body, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);
  insertNotif.run(ariaId, marcusId, 'like', Number(p1.lastInsertRowid), 'liked your Tokyo photo.', 0, '-1 hour');
  insertNotif.run(ariaId, marcusId, 'comment', Number(p1.lastInsertRowid), 'commented: "The cobalt spill across the crosswalk lines is unreal."', 0, '-55 minutes');
  insertNotif.run(ariaId, kaitoId, 'follow', kaitoId, 'started following you.', 1, '-3 hours');
  insertNotif.run(ariaId, adminId, 'creator', null, 'Your weekly Reels Reward of $142.50 has been credited to your Creator Wallet.', 0, '-6 hours');
  insertNotif.run(elenaId, marcusId, 'follow_request', marcusId, 'requested to follow your private account.', 0, '-40 minutes');

  // Creator Applications
  db.prepare(`
    INSERT INTO creator_applications (user_id, original_content_pledge, portfolio_note, follower_count_snapshot, engagement_score, fraud_risk_level, status, reviewed_by, review_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    ariaId,
    1,
    'Original Leica street photography and 60fps urban cinematography reels.',
    145,
    9.4,
    'low',
    'approved',
    adminId,
    'Verified original visual work and organic engagement.'
  );

  db.prepare(`
    INSERT INTO creator_applications (user_id, original_content_pledge, portfolio_note, follower_count_snapshot, engagement_score, fraud_risk_level, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    elenaId,
    1,
    'Architectural design walkthroughs, minimalist spatial photography, and lighting reels.',
    107,
    8.7,
    'low',
    'pending'
  );

  // Creator Transactions
  const insertTx = db.prepare(`
    INSERT INTO creator_transactions (user_id, from_user_id, type, amount_cents, description, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))
  `);
  insertTx.run(ariaId, null, 'reel_reward', 14250, 'Reels Creator Bonus · 28.1K organic views', 'completed', '-1 day');
  insertTx.run(ariaId, marcusId, 'gift', 999, 'Aura Digital Gift from @marcus.vance', 'completed', '-2 days');
  insertTx.run(ariaId, kaitoId, 'gift', 499, 'Prism Digital Gift from @kaito.sato', 'completed', '-3 days');
  insertTx.run(ariaId, null, 'payout', -15000, 'Bank Transfer Payout · Ending 4821', 'completed', '-7 days');

  // Sample Report for Admin Panel
  db.prepare(`
    INSERT INTO reports (reporter_id, target_type, target_id, reason, status)
    VALUES (?, 'post', ?, 'Verify commercial signage attribution in urban background.', 'open')
  `).run(kaitoId, Number(p4.lastInsertRowid));
}
