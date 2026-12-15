-- Blog D1 schema. The app also creates these tables on first request,
-- so importing this file is optional but recommended for a clean deployment.

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    real_name TEXT NOT NULL DEFAULT '',
    grp TEXT NOT NULL DEFAULT 'Blog用户',
    status TEXT NOT NULL DEFAULT '启用',
    color INTEGER NOT NULL DEFAULT 0,
    last_login TEXT,
    created_at TEXT,
    mail TEXT NOT NULL DEFAULT '',
    nick TEXT NOT NULL DEFAULT '',
    avatar_text TEXT NOT NULL DEFAULT '',
    avatar_color INTEGER NOT NULL DEFAULT 0,
    perm_system INTEGER NOT NULL DEFAULT 0,
    perm_pin INTEGER NOT NULL DEFAULT 0,
    perm_tag INTEGER NOT NULL DEFAULT 0,
    must_change_password INTEGER NOT NULL DEFAULT 0
  );

CREATE TABLE IF NOT EXISTS sys_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    parent_id INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0,
    code TEXT NOT NULL DEFAULT ''
  );

CREATE TABLE IF NOT EXISTS blog_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    category TEXT DEFAULT '未分类',
    content TEXT,
    status TEXT DEFAULT 'draft',
    author_id INTEGER DEFAULT 0,
    created_at INTEGER,
    updated_at INTEGER,
    public_visible INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0
  );

CREATE TABLE IF NOT EXISTS blog_settings (
    id INTEGER PRIMARY KEY,
    v TEXT,
    updated_at INTEGER
  );

CREATE TABLE IF NOT EXISTS blog_api_keys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    key_hash TEXT NOT NULL,
    created_at INTEGER,
    updated_at INTEGER,
    last_used_at INTEGER
  );

CREATE TABLE IF NOT EXISTS blog_image_owners (
    img_key TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER
  );

CREATE TABLE IF NOT EXISTS blog_viewer_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER,
    expires_at INTEGER
  );

CREATE TABLE IF NOT EXISTS op_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT,
    action TEXT,
    detail TEXT,
    ip TEXT,
    created_at TEXT
  );

CREATE INDEX IF NOT EXISTS idx_blog_posts_public
     ON blog_posts(status, public_visible, pinned DESC, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_blog_posts_author ON blog_posts(author_id);

CREATE INDEX IF NOT EXISTS idx_blog_viewer_user ON blog_viewer_sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_blog_viewer_exp ON blog_viewer_sessions(expires_at);

INSERT OR IGNORE INTO sys_groups(name,parent_id,sort,code) VALUES
  ('管理员',0,1,'admin'),
  ('Blog用户',0,2,'blog');
