// Usage: node scripts/seed-admin.mjs <password> [username] [display_name]
// Prints SQL that creates the admin (forced password change on first login)
// plus a welcome post. Pipe it to wrangler d1 execute --file, or run via API.
import { pbkdf2Sync, randomBytes } from 'node:crypto';

const password = process.argv[2];
const username = process.argv[3] || 'admin';
const display = process.argv[4] || 'alay';
if (!password) { console.error('missing password'); process.exit(1); }

const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256');
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

console.log(`INSERT OR IGNORE INTO users(username, display_name, password_hash, password_salt, role, must_change_password)
VALUES(${q(username)}, ${q(display)}, ${q(hash.toString('base64'))}, ${q(salt.toString('base64'))}, 'admin', 1);
INSERT OR IGNORE INTO posts(slug,title,summary,content_md,cover_url,category,author_id,status,pinned,published_at)
SELECT 'welcome','新站开张','GitHub 存代码，Cloudflare Pages 发布，D1 存文章，R2 存图片。',
'这是新 Blog 的第一篇文章。\n\n## 这套结构\n\n- 代码在 GitHub，推送后 Cloudflare Pages 自动发布。\n- 文章、标签、用户存在 D1，发文即时生效。\n- 图片存放在 R2，通过 img.alay.cc.cd 访问。\n\n登录后在前台就能写文章、管理标签和用户。',
'https://img.alay.cc.cd/covers/welcome.jpg','随笔',id,'published',1,datetime('now')
FROM users WHERE username=${q(username)};
INSERT OR IGNORE INTO tags(name, slug) VALUES('Blog','blog'),('Cloudflare','cloudflare');
INSERT OR IGNORE INTO post_tags(post_id, tag_id)
SELECT p.id, t.id FROM posts p, tags t WHERE p.slug='welcome' AND t.name IN ('Blog','Cloudflare');`);
