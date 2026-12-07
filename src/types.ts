export interface User {
  id: number;
  username: string;
  display_name: string;
  email?: string | null;
  phone?: string | null;
  bio: string;
  avatar_url: string;
  website: string;
  is_verified: number;
  is_private: number;
  safe_mode: number;
  role: 'user' | 'creator' | 'admin';
  is_banned?: number;
  creator_status: 'none' | 'pending' | 'approved' | 'rejected';
  wallet_balance_cents: number;
  seed_follower_boost?: number;
  followers_count?: number;
  following_count?: number;
  unread_notifications?: number;
  unread_messages?: number;
}

export interface Post {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  is_verified: number;
  creator_status?: string;
  type: 'photo' | 'video' | 'reel';
  media_url: string;
  thumbnail_url: string;
  caption: string;
  hashtags: string;
  location: string;
  audio_title: string;
  views_count: number;
  duration_sec: number;
  likes_count: number;
  comments_count: number;
  is_liked: number | boolean;
  is_saved: number | boolean;
  is_following?: number | boolean;
  created_at: string;
}

export interface CommentItem {
  id: number;
  post_id: number;
  user_id: number;
  parent_id: number | null;
  username: string;
  display_name: string;
  avatar_url: string;
  is_verified: number;
  body: string;
  created_at: string;
}

export interface StoryItem {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  is_verified: number;
  media_url: string;
  media_type: 'photo' | 'video';
  caption: string;
  highlight_title: string | null;
  expires_at: string;
  created_at: string;
}

export interface ConversationMember {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  is_verified: number;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_username: string;
  sender_name?: string;
  sender_avatar?: string;
  type: 'text' | 'photo' | 'video' | 'voice';
  body: string;
  media_url: string;
  reactions_json: string;
  is_read: number;
  created_at: string;
}

export interface Conversation {
  id: number;
  name: string | null;
  is_group: number;
  members: ConversationMember[];
  lastMessage?: ChatMessage;
  unreadCount: number;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  actor_id: number | null;
  actor_username?: string;
  actor_name?: string;
  actor_avatar?: string;
  type: string;
  entity_id: number | null;
  body: string;
  is_read: number;
  created_at: string;
}

export interface LiveStream {
  streamId: number;
  hostId: number;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  viewerCount: number;
}

export interface CreatorDashboardData {
  followerCount: number;
  minFollowersRequired: number;
  eligible: boolean;
  creatorStatus: string;
  walletBalanceCents: number;
  totalPosts: number;
  totalViews: number;
  totalLikes: number;
  engagementRate: number;
  fraudRiskLevel: string;
  application: any;
  transactions: Array<{
    id: number;
    type: string;
    amount_cents: number;
    description: string;
    status: string;
    from_username?: string;
    created_at: string;
  }>;
  reelsAnalytics: Array<{
    id: number;
    caption: string;
    thumbnail_url: string;
    views_count: number;
    likes_count: number;
    comments_count: number;
    duration_sec: number;
    created_at: string;
  }>;
}
