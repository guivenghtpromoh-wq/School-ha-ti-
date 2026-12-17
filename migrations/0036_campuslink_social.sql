-- CampusLink — réseau social éducatif intégré à School Haïti.
-- Toutes les tables sont préfixées par cl_ et reliées à l'identité existante (users.id)
-- et aux établissements existants (organizations.id). Aucune table d'identité,
-- de mot de passe ou de compte séparé n'est créée.

-- 1. Profil social (extension de l'identité School Haïti, clé = users.id)
CREATE TABLE IF NOT EXISTS cl_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_media_id TEXT,
  links TEXT NOT NULL DEFAULT '[]',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  show_institution BOOLEAN NOT NULL DEFAULT TRUE,
  show_role BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT,
  -- Copies de contrôle synchronisées depuis School Haïti à chaque session (jamais saisies par l'utilisateur)
  organization_id TEXT REFERENCES organizations(id),
  is_minor BOOLEAN NOT NULL DEFAULT TRUE,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | RESTRICTED | SUSPENDED
  restricted_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_profiles_handle_lower ON cl_profiles (LOWER(handle));

-- 2. Paramètres sociaux (confidentialité, notifications, lecture, accessibilité)
CREATE TABLE IF NOT EXISTS cl_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  who_can_message TEXT NOT NULL DEFAULT 'FOLLOWERS', -- EVERYONE | FOLLOWERS | MUTUAL | NOBODY
  allow_message_requests BOOLEAN NOT NULL DEFAULT TRUE,
  who_can_comment TEXT NOT NULL DEFAULT 'EVERYONE', -- EVERYONE | FOLLOWERS | NOBODY
  who_can_mention TEXT NOT NULL DEFAULT 'FOLLOWERS', -- EVERYONE | FOLLOWERS | NOBODY
  show_activity BOOLEAN NOT NULL DEFAULT TRUE,
  autoplay BOOLEAN NOT NULL DEFAULT TRUE,
  autoplay_cellular BOOLEAN NOT NULL DEFAULT TRUE,
  data_saver BOOLEAN NOT NULL DEFAULT FALSE,
  video_quality TEXT NOT NULL DEFAULT 'AUTO', -- AUTO | LOW | HIGH
  start_muted BOOLEAN NOT NULL DEFAULT TRUE,
  preload_next BOOLEAN NOT NULL DEFAULT TRUE,
  captions_default BOOLEAN NOT NULL DEFAULT FALSE,
  reduce_motion BOOLEAN NOT NULL DEFAULT FALSE,
  text_scale INTEGER NOT NULL DEFAULT 100,
  notif_likes BOOLEAN NOT NULL DEFAULT TRUE,
  notif_comments BOOLEAN NOT NULL DEFAULT TRUE,
  notif_follows BOOLEAN NOT NULL DEFAULT TRUE,
  notif_messages BOOLEAN NOT NULL DEFAULT TRUE,
  notif_communities BOOLEAN NOT NULL DEFAULT TRUE,
  notif_events BOOLEAN NOT NULL DEFAULT TRUE,
  notif_push BOOLEAN NOT NULL DEFAULT FALSE,
  hide_lockscreen_content BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_languages TEXT NOT NULL DEFAULT '["fr","ht"]',
  declared_interests TEXT NOT NULL DEFAULT '[]',
  recommendations_reset_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Médias (fichiers vidéo, image, sous-titres, audio, avatars)
CREATE TABLE IF NOT EXISTS cl_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id),
  kind TEXT NOT NULL, -- VIDEO | IMAGE | CAPTIONS | AUDIO
  purpose TEXT NOT NULL DEFAULT 'POST', -- POST | COVER | CAPTIONS | AVATAR | COMMUNITY | EVENT | INSTITUTION | DRAFT_SOURCE
  storage_ref TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'UPLOADED', -- UPLOADED | READY | REJECTED | DELETED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_media_owner ON cl_media (owner_id);

-- 4. Communautés et clubs
CREATE TABLE IF NOT EXISTS cl_communities (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'COMMUNITY', -- COMMUNITY | CLUB
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'OTHER',
  rules TEXT NOT NULL DEFAULT '',
  cover_media_id TEXT REFERENCES cl_media(id),
  visibility TEXT NOT NULL DEFAULT 'PUBLIC', -- PUBLIC | INSTITUTION | PRIVATE
  join_policy TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | REQUEST | INVITE
  organization_id TEXT REFERENCES organizations(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | RESTRICTED | ARCHIVED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_communities_org ON cl_communities (organization_id);

CREATE TABLE IF NOT EXISTS cl_community_members (
  community_id TEXT NOT NULL REFERENCES cl_communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'MEMBER', -- OWNER | ADMIN | MODERATOR | MEMBER
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | PENDING | INVITED | BANNED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_community_members_user ON cl_community_members (user_id, status);

-- 5. Événements
CREATE TABLE IF NOT EXISTS cl_events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id),
  organization_id TEXT REFERENCES organizations(id),
  community_id TEXT REFERENCES cl_communities(id),
  is_official BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  rules TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'MEETING',
  cover_media_id TEXT REFERENCES cl_media(id),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  mode TEXT NOT NULL DEFAULT 'IN_PERSON', -- IN_PERSON | ONLINE | HYBRID
  location TEXT NOT NULL DEFAULT '',
  online_url TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'INSTITUTION', -- PUBLIC | INSTITUTION | COMMUNITY
  capacity INTEGER,
  show_participants BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'SCHEDULED', -- SCHEDULED | CANCELLED | REMOVED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_events_start ON cl_events (starts_at);

CREATE TABLE IF NOT EXISTS cl_event_participants (
  event_id TEXT NOT NULL REFERENCES cl_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);

-- 6. Publications (vidéos, images, discussions texte, brouillons)
CREATE TABLE IF NOT EXISTS cl_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id),
  kind TEXT NOT NULL DEFAULT 'VIDEO', -- VIDEO | IMAGE | TEXT
  status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | UPLOADING | PROCESSING | AVAILABLE | FAILED | REJECTED | REMOVED
  visibility TEXT NOT NULL DEFAULT 'FOLLOWERS', -- PUBLIC | INSTITUTION | FOLLOWERS | COMMUNITY | PRIVATE
  community_id TEXT REFERENCES cl_communities(id),
  event_id TEXT REFERENCES cl_events(id),
  is_official BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'fr',
  category TEXT NOT NULL DEFAULT 'OTHER',
  media_id TEXT REFERENCES cl_media(id),
  cover_media_id TEXT REFERENCES cl_media(id),
  captions_media_id TEXT REFERENCES cl_media(id),
  duration_ms INTEGER,
  allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  allow_shares BOOLEAN NOT NULL DEFAULT TRUE,
  edit_spec TEXT NOT NULL DEFAULT '{}',
  failure_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_cl_posts_author ON cl_posts (author_id, status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_cl_posts_feed ON cl_posts (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_cl_posts_community ON cl_posts (community_id, status);

CREATE TABLE IF NOT EXISTS cl_post_hashtags (
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (post_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_cl_post_hashtags_tag ON cl_post_hashtags (tag);

CREATE TABLE IF NOT EXISTS cl_mentions (
  id TEXT PRIMARY KEY,
  post_id TEXT REFERENCES cl_posts(id) ON DELETE CASCADE,
  comment_id TEXT,
  mentioned_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_mentions_user ON cl_mentions (mentioned_user_id);

-- 7. Interactions (contraintes d'unicité: une action par utilisateur et par contenu)
CREATE TABLE IF NOT EXISTS cl_likes (
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_likes_user ON cl_likes (user_id);

CREATE TABLE IF NOT EXISTS cl_saves (
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS cl_shares (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, -- LINK | CONVERSATION | SYSTEM
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_shares_post ON cl_shares (post_id);

-- Signaux de visionnage agrégés par utilisateur et par publication
CREATE TABLE IF NOT EXISTS cl_watch (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  views INTEGER NOT NULL DEFAULT 0,
  watch_ms_total INTEGER NOT NULL DEFAULT 0,
  max_percent INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0,
  quick_skips INTEGER NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_watch_post ON cl_watch (post_id);

CREATE TABLE IF NOT EXISTS cl_feedback (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, -- NOT_INTERESTED | HIDDEN
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id, kind)
);

CREATE TABLE IF NOT EXISTS cl_hidden_creators (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, creator_id)
);

CREATE TABLE IF NOT EXISTS cl_followed_hashtags (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, tag)
);

-- 8. Commentaires et réponses
CREATE TABLE IF NOT EXISTS cl_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES cl_posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES cl_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'VISIBLE', -- VISIBLE | HIDDEN | REMOVED
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_comments_post ON cl_comments (post_id, parent_id, created_at);

CREATE TABLE IF NOT EXISTS cl_comment_likes (
  comment_id TEXT NOT NULL REFERENCES cl_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (comment_id, user_id)
);

-- 9. Relations sociales
CREATE TABLE IF NOT EXISTS cl_follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ACCEPTED', -- PENDING | ACCEPTED | REJECTED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_follows_following ON cl_follows (following_id, status);

CREATE TABLE IF NOT EXISTS cl_blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_blocks_blocked ON cl_blocks (blocked_id);

-- 10. Messagerie privée (contenu chiffré de bout en bout avec les clés existantes)
CREATE TABLE IF NOT EXISTS cl_conversations (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cl_conversation_members (
  conversation_id TEXT NOT NULL REFERENCES cl_conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | REQUEST | ARCHIVED | DECLINED
  last_read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cl_conv_members_user ON cl_conversation_members (user_id, state);

CREATE TABLE IF NOT EXISTS cl_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES cl_conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  sender_public_key TEXT NOT NULL,
  recipient_public_key TEXT NOT NULL,
  reply_to_id TEXT,
  status TEXT NOT NULL DEFAULT 'SENT', -- SENT | DELETED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_messages_conv ON cl_messages (conversation_id, created_at);

-- 11. Notifications sociales
CREATE TABLE IF NOT EXISTS cl_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_notifications_user ON cl_notifications (user_id, is_read, created_at DESC);

-- 12. Espaces officiels des établissements (identité fournie par organizations)
CREATE TABLE IF NOT EXISTS cl_institution_spaces (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  description TEXT NOT NULL DEFAULT '',
  presentation TEXT NOT NULL DEFAULT '',
  logo_media_id TEXT REFERENCES cl_media(id),
  cover_media_id TEXT REFERENCES cl_media(id),
  public_location TEXT NOT NULL DEFAULT '',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Représentants autorisés à publier au nom d'un établissement (accordé explicitement)
CREATE TABLE IF NOT EXISTS cl_institution_publishers (
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organization_id, user_id)
);

-- 13. Modérateurs CampusLink (jamais déduits d'un rôle scolaire)
CREATE TABLE IF NOT EXISTS cl_moderators (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL, -- GLOBAL | ORGANIZATION
  organization_id TEXT NOT NULL DEFAULT '',
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, scope, organization_id)
);

-- 14. Signalements, décisions et recours
CREATE TABLE IF NOT EXISTS cl_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, -- POST | COMMENT | PROFILE | MESSAGE | COMMUNITY | EVENT
  target_id TEXT NOT NULL,
  target_owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  organization_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'RECEIVED', -- RECEIVED | IN_REVIEW | ACTION_REQUIRED | RESOLVED | REJECTED | APPEALED
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_reports_status ON cl_reports (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cl_reports_open ON cl_reports (reporter_id, target_type, target_id) WHERE status IN ('RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED');

CREATE TABLE IF NOT EXISTS cl_moderation_actions (
  id TEXT PRIMARY KEY,
  report_id TEXT REFERENCES cl_reports(id) ON DELETE SET NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL, -- REMOVE_CONTENT | HIDE_CONTENT | RESTORE_CONTENT | WARN_USER | RESTRICT_USER | SUSPEND_USER | REINSTATE_USER | DISMISS
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_mod_actions_owner ON cl_moderation_actions (target_owner_id);

CREATE TABLE IF NOT EXISTS cl_appeals (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES cl_moderation_actions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | UPHELD | OVERTURNED
  decided_by TEXT REFERENCES users(id),
  decision_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  UNIQUE (action_id, user_id)
);

-- 15. Journal d'audit CampusLink (acteur, action, objet, date, motif, résultat)
CREATE TABLE IF NOT EXISTS cl_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id),
  actor_scope TEXT NOT NULL DEFAULT 'SCHOOL',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT 'SUCCESS',
  details TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cl_audit_created ON cl_audit_logs (created_at DESC);
