// alay-blog: Cloudflare Pages Functions (SSR + API)
// Data: D1 (users/posts/tags) · Images: R2 (img.alay.cc.cd)

const enc = new TextEncoder();
const dec = new TextDecoder();

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
function html(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
function redirect(to, status = 302) {
  return new Response(null, { status, headers: { location: to } });
}
function slugify(s = '') {
  const out = String(s).trim().toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-').replace(/^-|-$/g, '');
  return out || 'post';
}
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'));
  if (isNaN(d)) return String(s).slice(0, 10);
  return d.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '-');
}
function nowSql() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function b64(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function unb64(s) { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function randHex(n = 16) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function sha256Hex(s) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function hashPassword(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return { hash: b64(new Uint8Array(bits)), salt: b64(salt) };
}
function timingSafeEq(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- Markdown (safe subset, raw HTML is escaped) ----------
function inline(s) {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy">');
  out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return out;
}
export function renderMarkdown(md = '') {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0, list = null, para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flushPara(); flushList();
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.+)$/);
    if (h) { flushPara(); flushList(); const lv = h[1].length; out.push(`<h${lv} id="${esc(slugify(h[2]))}">${inline(h[2])}</h${lv}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flushPara(); flushList(); out.push('<hr>'); i++; continue; }
    if (/^\s*>\s?/.test(line)) {
      flushPara(); flushList();
      const buf = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${renderMarkdown(buf.join('\n'))}</blockquote>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      flushPara(); flushList();
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const ul = line.match(/^\s*[-*+]\s+(.+)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (list !== type) { flushList(); out.push(`<${type}>`); list = type; }
      out.push(`<li>${inline((ul || ol)[1])}</li>`); i++; continue;
    }
    if (!line.trim()) { flushPara(); flushList(); i++; continue; }
    para.push(line.trim()); i++;
  }
  flushPara(); flushList();
  return out.join('\n');
}
function headingsOf(md = '') {
  const out = [];
  for (const line of String(md).split('\n')) {
    const m = line.match(/^(#{2,3})\s+(.+)$/);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*`]/g, ''), id: slugify(m[2]) });
  }
  return out;
}
function excerpt(md = '', n = 140) {
  const t = String(md).replace(/```[\s\S]*?```/g, ' ').replace(/[#>*`\-|\[\]()!]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
}

// ---------- DB helpers ----------
async function getSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = { site_name: env.SITE_NAME || "alay's blog", site_description: '', about: '' };
  for (const r of rows.results || []) s[r.key] = r.value;
  return s;
}
async function currentUser(request, env) {
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)session=([^;]+)/);
  if (!m) return null;
  const hash = await sha256Hex(decodeURIComponent(m[1]));
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.role, u.disabled, u.must_change_password
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
  ).bind(hash).first();
  if (!row || row.disabled) return null;
  return row;
}
async function createSession(env, userId) {
  const token = randHex(32);
  const hash = await sha256Hex(token);
  const exp = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 19).replace('T', ' ');
  await env.DB.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES(?,?,?)').bind(hash, userId, exp).run();
  return `session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}`;
}
async function tagsForPosts(env, postIds) {
  const map = new Map();
  if (!postIds.length) return map;
  const ph = postIds.map(() => '?').join(',');
  const rows = await env.DB.prepare(
    `SELECT pt.post_id, t.id, t.name, t.slug FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id IN (${ph}) ORDER BY t.name`
  ).bind(...postIds).all();
  for (const r of rows.results || []) {
    if (!map.has(r.post_id)) map.set(r.post_id, []);
    map.get(r.post_id).push(r);
  }
  return map;
}
async function ensureTags(env, names) {
  const ids = [];
  for (const raw of names || []) {
    const name = String(raw).trim().slice(0, 40);
    if (!name) continue;
    const slug = slugify(name);
    await env.DB.prepare('INSERT OR IGNORE INTO tags(name, slug) VALUES(?,?)').bind(name, slug).run();
    const t = await env.DB.prepare('SELECT id FROM tags WHERE name = ? OR slug = ?').bind(name, slug).first();
    if (t && !ids.includes(t.id)) ids.push(t.id);
  }
  return ids;
}
async function uniqueSlug(env, base, excludeId = 0) {
  let slug = slugify(base), n = 2;
  while (true) {
    const row = await env.DB.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').bind(slug, excludeId).first();
    if (!row) return slug;
    slug = `${slugify(base)}-${n++}`;
  }
}

// ---------- Layout ----------
function layout({ settings, user, title, description, content, active = '' }) {
  const site = settings.site_name || "alay's blog";
  const nav = [
    ['/', '首页', 'home'], ['/archive', '归档', 'archive'], ['/categories', '分类', 'categories'],
    ['/tags', '标签', 'tags'], ['/about', '关于', 'about'],
  ].map(([href, label, key]) => `<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`).join('');
  const userArea = user
    ? `<a href="/admin">管理</a><a href="/admin#write">写文章</a><span class="who">${esc(user.display_name)}${user.role === 'admin' ? ' · admin' : ''}</span><button class="linklike" data-logout>退出</button>`
    : `<a href="/login">登录</a>`;
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? `${title} · ${site}` : site)}</title>
<meta name="description" content="${esc(description || settings.site_description || '')}">
<link rel="icon" href="/favicon.svg"><link rel="alternate" type="application/rss+xml" title="${esc(site)}" href="/rss.xml">
<link rel="stylesheet" href="/assets/style.css">
</head><body>
<header class="site-head"><div class="wrap head-in">
  <a class="brand" href="/"><span class="brand-mark">a</span><span>${esc(site)}</span></a>
  <nav class="main-nav">${nav}</nav>
  <form class="search" action="/" method="get"><input name="q" placeholder="搜索文章" aria-label="搜索文章"></form>
  <div class="user-area">${userArea}</div>
</div></header>
<main class="wrap">${content}</main>
<footer class="site-foot"><div class="wrap">© ${new Date().getFullYear()} ${esc(site)} · <a href="/rss.xml">RSS</a> · Powered by Cloudflare Pages + D1 + R2</div></footer>
<script src="/assets/app.js" defer></script>
</body></html>`;
}
function postCard(p, tags = []) {
  const cover = p.cover_url ? `<a class="card-cover" href="/post/${esc(p.slug)}"><img src="${esc(p.cover_url)}" alt="" loading="lazy"></a>` : '';
  const badges = `${p.pinned ? '<span class="badge pin">置顶</span>' : ''}${p.status !== 'published' ? `<span class="badge">${p.status === 'draft' ? '草稿' : '私密'}</span>` : ''}`;
  return `<article class="card">${cover}<div class="card-body">
    <h2>${badges}<a href="/post/${esc(p.slug)}">${esc(p.title)}</a></h2>
    <p class="summary">${esc(p.summary || excerpt(p.content_md))}</p>
    <div class="meta"><span>${fmtDate(p.published_at || p.created_at)}</span><span>${esc(p.author_name || '')}</span>
    <a href="/category/${encodeURIComponent(p.category)}">${esc(p.category)}</a>
    ${tags.map((t) => `<a class="tag" href="/tag/${esc(t.slug)}">#${esc(t.name)}</a>`).join('')}
    <a class="readmore" href="/post/${esc(p.slug)}">阅读全文</a></div>
  </div></article>`;
}
async function listPosts(env, { where = "p.status = 'published'", binds = [], page = 1, per = 10 }) {
  const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM posts p WHERE ${where}`).bind(...binds).first();
  const total = totalRow?.c || 0;
  const rows = await env.DB.prepare(
    `SELECT p.*, u.display_name AS author_name FROM posts p JOIN users u ON u.id = p.author_id
     WHERE ${where} ORDER BY p.pinned DESC, COALESCE(p.published_at, p.created_at) DESC, p.id DESC LIMIT ? OFFSET ?`
  ).bind(...binds, per, (page - 1) * per).all();
  const posts = rows.results || [];
  const tagMap = await tagsForPosts(env, posts.map((p) => p.id));
  return { posts, tagMap, total, pages: Math.max(1, Math.ceil(total / per)) };
}
function pager(base, page, pages) {
  if (pages <= 1) return '';
  const sep = base.includes('?') ? '&' : '?';
  const prev = page > 1 ? `<a href="${base}${sep}page=${page - 1}">← 上一页</a>` : '<span></span>';
  const next = page < pages ? `<a href="${base}${sep}page=${page + 1}">下一页 →</a>` : '<span></span>';
  return `<div class="pager">${prev}<span>${page} / ${pages}</span>${next}</div>`;
}
async function homePage(env, settings, user, url) {
  const q = (url.searchParams.get('q') || '').trim();
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  let where = "p.status = 'published'", binds = [];
  if (user) { where = "(p.status = 'published' OR p.author_id = ?" + (user.role === 'admin' ? " OR p.status != 'published'" : '') + ')'; binds = [user.id]; }
  if (q) { where += ' AND (p.title LIKE ? OR p.content_md LIKE ? OR p.category LIKE ?)'; binds.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const { posts, tagMap, pages } = await listPosts(env, { where, binds, page });
  const hero = page === 1 && !q ? `<section class="hero"><h1>${esc(settings.site_name)}</h1><p>${esc(settings.site_description || '')}</p></section>` : '';
  const list = posts.length
    ? posts.map((p) => postCard(p, tagMap.get(p.id) || [])).join('')
    : `<div class="empty">${q ? `没有找到「${esc(q)}」相关的文章。` : '还没有文章。登录后写第一篇吧。'}</div>`;
  return html(layout({ settings, user, title: q ? `搜索：${q}` : '', active: 'home', content: hero + list + pager(q ? `/?q=${encodeURIComponent(q)}` : '/', page, pages) }));
}
async function postPage(env, settings, user, slug) {
  const p = await env.DB.prepare(
    `SELECT p.*, u.display_name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.slug = ?`
  ).bind(slug).first();
  if (!p) return notFound(settings, user);
  const canSee = p.status === 'published' || (user && (user.role === 'admin' || user.id === p.author_id));
  if (!canSee) return notFound(settings, user);
  if (p.status === 'published' && (!user || user.id !== p.author_id)) {
    await env.DB.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').bind(p.id).run();
    p.views++;
  }
  const tagMap = await tagsForPosts(env, [p.id]);
  const tags = tagMap.get(p.id) || [];
  const heads = headingsOf(p.content_md);
  const toc = heads.length >= 2
    ? `<aside class="toc"><div class="toc-title">目录</div>${heads.map((h) => `<a class="lv${h.level}" href="#${esc(h.id)}">${esc(h.text)}</a>`).join('')}</aside>` : '';
  const editBtn = user && (user.role === 'admin' || user.id === p.author_id)
    ? `<a class="btn small" href="/admin#edit-${p.id}">编辑</a>` : '';
  const prevNext = await env.DB.prepare(
    `SELECT slug, title, published_at FROM posts WHERE status='published' AND id != ? ORDER BY ABS(julianday(COALESCE(published_at,created_at)) - julianday(?)) LIMIT 2`
  ).bind(p.id, p.published_at || p.created_at).all();
  const related = (prevNext.results || []).map((r) => `<a href="/post/${esc(r.slug)}">${esc(r.title)}</a>`).join('');
  const content = `<div class="post-layout"><article class="post">
    <h1>${p.pinned ? '<span class="badge pin">置顶</span>' : ''}${esc(p.title)}</h1>
    <div class="meta post-meta"><span>${fmtDate(p.published_at || p.created_at)}</span><span>${esc(p.author_name)}</span>
    <a href="/category/${encodeURIComponent(p.category)}">${esc(p.category)}</a><span>${p.views} 次阅读</span>${editBtn}</div>
    ${p.cover_url ? `<img class="post-cover" src="${esc(p.cover_url)}" alt="">` : ''}
    <div class="post-body">${renderMarkdown(p.content_md)}</div>
    <div class="post-tags">${tags.map((t) => `<a class="tag" href="/tag/${esc(t.slug)}">#${esc(t.name)}</a>`).join('')}</div>
    ${related ? `<div class="related"><div class="toc-title">相关文章</div>${related}</div>` : ''}
  </article>${toc}</div>`;
  return html(layout({ settings, user, title: p.title, description: p.summary || excerpt(p.content_md), content }));
}
function notFound(settings, user) {
  return html(layout({ settings, user, title: '404', content: '<div class="empty"><h1>404</h1><p>页面不存在，或文章未公开。</p><p><a href="/">回首页</a></p></div>' }), 404);
}
async function archivePage(env, settings, user) {
  const rows = await env.DB.prepare(
    `SELECT slug, title, category, COALESCE(published_at, created_at) AS d FROM posts WHERE status='published' ORDER BY d DESC`
  ).all();
  const groups = new Map();
  for (const r of rows.results || []) {
    const ym = String(r.d).slice(0, 7);
    if (!groups.has(ym)) groups.set(ym, []);
    groups.get(ym).push(r);
  }
  const content = `<h1 class="page-title">归档</h1>` + ([...groups.entries()].map(([ym, items]) =>
    `<section class="archive-group"><h2>${esc(ym)}</h2>${items.map((r) =>
      `<div class="archive-row"><span>${esc(String(r.d).slice(5, 10))}</span><a href="/post/${esc(r.slug)}">${esc(r.title)}</a><small>${esc(r.category)}</small></div>`).join('')}</section>`
  ).join('') || '<div class="empty">还没有文章。</div>');
  return html(layout({ settings, user, title: '归档', active: 'archive', content }));
}
async function categoriesPage(env, settings, user) {
  const rows = await env.DB.prepare(
    `SELECT category, COUNT(*) AS c FROM posts WHERE status='published' GROUP BY category ORDER BY c DESC, category`
  ).all();
  const content = `<h1 class="page-title">分类</h1><div class="chips">${(rows.results || []).map((r) =>
    `<a class="chip" href="/category/${encodeURIComponent(r.category)}">${esc(r.category)} <small>${r.c}</small></a>`).join('') || '<div class="empty">暂无分类。</div>'}</div>`;
  return html(layout({ settings, user, title: '分类', active: 'categories', content }));
}
async function tagsPage(env, settings, user) {
  const rows = await env.DB.prepare(
    `SELECT t.name, t.slug, COUNT(pt.post_id) AS c FROM tags t LEFT JOIN post_tags pt ON pt.tag_id = t.id
     LEFT JOIN posts p ON p.id = pt.post_id AND p.status='published' GROUP BY t.id ORDER BY c DESC, t.name`
  ).all();
  const content = `<h1 class="page-title">标签</h1><div class="chips">${(rows.results || []).map((r) =>
    `<a class="chip" href="/tag/${esc(r.slug)}">#${esc(r.name)} <small>${r.c}</small></a>`).join('') || '<div class="empty">暂无标签。</div>'}</div>`;
  return html(layout({ settings, user, title: '标签', active: 'tags', content }));
}
async function filteredList(env, settings, user, url, kind, value) {
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  let where, binds, title;
  if (kind === 'category') {
    where = "p.status='published' AND p.category = ?"; binds = [value]; title = `分类：${value}`;
  } else {
    const t = await env.DB.prepare('SELECT * FROM tags WHERE slug = ?').bind(value).first();
    if (!t) return notFound(settings, user);
    where = "p.status='published' AND p.id IN (SELECT post_id FROM post_tags WHERE tag_id = ?)";
    binds = [t.id]; title = `标签：#${t.name}`;
  }
  const { posts, tagMap, pages } = await listPosts(env, { where, binds, page });
  const content = `<h1 class="page-title">${esc(title)}</h1>` +
    (posts.map((p) => postCard(p, tagMap.get(p.id) || [])).join('') || '<div class="empty">暂无文章。</div>') +
    pager(`/${kind}/${encodeURIComponent(value)}`, page, pages);
  return html(layout({ settings, user, title, content }));
}

async function setupPage(env, settings, user) {
  const c = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
  if (c.c > 0) return redirect(user ? '/admin' : '/login');
  const content = `<div class="auth-box"><h1>首次设置</h1>
    <p class="muted">创建唯一的 admin 账号。设置完成后此页面自动关闭。</p>
    <form id="setup-form">
      <label>用户名<input name="username" value="admin" required pattern="[A-Za-z0-9_.-]{2,32}"></label>
      <label>显示名<input name="display_name" value="alay" required maxlength="40"></label>
      <label>密码<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <label>确认密码<input name="password2" type="password" required minlength="8" autocomplete="new-password"></label>
      <button class="btn primary block" type="submit">创建 admin 并登录</button>
      <p class="form-msg" id="setup-msg"></p>
    </form></div>`;
  return html(layout({ settings, user: null, title: '首次设置', content }));
}
function loginPage(settings, user) {
  if (user) return redirect('/admin');
  const content = `<div class="auth-box"><h1>登录</h1>
    <form id="login-form">
      <label>用户名<input name="username" required autocomplete="username"></label>
      <label>密码<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="btn primary block" type="submit">登录</button>
      <p class="form-msg" id="login-msg"></p>
    </form></div>`;
  return html(layout({ settings, user: null, title: '登录', content }));
}
function adminPage(settings, user) {
  if (!user) return redirect('/login');
  if (user.must_change_password) {
    const content = `<div class="auth-box"><h1>修改默认密码</h1>
      <p class="muted">当前是默认密码，改完才能进入管理。</p>
      <form id="force-password-form">
        <label>原密码<input name="old_password" type="password" required autocomplete="current-password"></label>
        <label>新密码（至少 8 位）<input name="new_password" type="password" required minlength="8" autocomplete="new-password"></label>
        <label>确认新密码<input name="new_password2" type="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn primary block" type="submit">修改并进入管理</button>
        <p class="form-msg" id="force-msg"></p>
      </form></div>`;
    return html(layout({ settings, user, title: '修改默认密码', content }));
  }
  const tabs = [
    ['posts', '文章'], ['write', '写文章'], ['tags', '标签管理'],
    ...(user.role === 'admin' ? [['users', '用户管理'], ['settings', '站点设置']] : []),
    ['images', '图片'], ['profile', '我的账号'],
  ].map(([k, label]) => `<button class="admin-tab" data-tab="${k}">${label}</button>`).join('');
  const content = `<div class="admin" data-role="${esc(user.role)}" data-user-id="${user.id}">
    <div class="admin-head"><h1>管理</h1><span class="muted">${esc(user.display_name)}（${esc(user.username)} · ${esc(user.role)}）</span></div>
    <div class="admin-tabs">${tabs}</div>
    <section id="tab-posts" class="admin-panel"></section>
    <section id="tab-write" class="admin-panel" hidden></section>
    <section id="tab-tags" class="admin-panel" hidden></section>
    ${user.role === 'admin' ? '<section id="tab-users" class="admin-panel" hidden></section><section id="tab-settings" class="admin-panel" hidden></section>' : ''}
    <section id="tab-images" class="admin-panel" hidden></section>
    <section id="tab-profile" class="admin-panel" hidden></section>
  </div>`;
  return html(layout({ settings, user, title: '管理', content }));
}
async function rss(env, settings) {
  const rows = await env.DB.prepare(
    `SELECT p.*, u.display_name AS author_name FROM posts p JOIN users u ON u.id=p.author_id
     WHERE p.status='published' ORDER BY COALESCE(p.published_at,p.created_at) DESC LIMIT 50`
  ).all();
  const site = (env.SITE_URL || 'https://alay.cc.cd').replace(/\/$/, '');
  const items = (rows.results || []).map((p) => `<item>
    <title>${esc(p.title)}</title><link>${site}/post/${esc(p.slug)}</link>
    <guid>${site}/post/${esc(p.slug)}</guid>
    <pubDate>${new Date(String(p.published_at || p.created_at).replace(' ', 'T') + 'Z').toUTCString()}</pubDate>
    <author>${esc(p.author_name)}</author><category>${esc(p.category)}</category>
    <description>${esc(p.summary || excerpt(p.content_md))}</description></item>`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>
    <title>${esc(settings.site_name)}</title><link>${site}</link>
    <description>${esc(settings.site_description || '')}</description>${items}</channel></rss>`,
    { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
}
async function sitemap(env) {
  const rows = await env.DB.prepare(`SELECT slug, updated_at FROM posts WHERE status='published'`).all();
  const site = (env.SITE_URL || 'https://alay.cc.cd').replace(/\/$/, '');
  const urls = ['/', '/archive', '/categories', '/tags', '/about']
    .map((u) => `<url><loc>${site}${u}</loc></url>`).join('') +
    (rows.results || []).map((p) => `<url><loc>${site}/post/${esc(p.slug)}</loc><lastmod>${esc(String(p.updated_at).slice(0, 10))}</lastmod></url>`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}

// ---------- API ----------
async function readJson(request) {
  try { return await request.json(); } catch { return {}; }
}
function requireUser(user) { return user ? null : json({ error: '未登录' }, 401); }
function requireAdmin(user) {
  if (!user) return json({ error: '未登录' }, 401);
  if (user.role !== 'admin') return json({ error: '需要 admin 权限' }, 403);
  return null;
}
async function api(request, env, user, parts) {
  const method = request.method;
  const [a, b] = parts; // after /api

  if (a === 'setup' && method === 'POST') {
    const c = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
    if (c.c > 0) return json({ error: '已完成首次设置' }, 403);
    const body = await readJson(request);
    const username = String(body.username || 'admin').trim();
    const display = String(body.display_name || username).trim().slice(0, 40);
    const password = String(body.password || '');
    if (!/^[A-Za-z0-9_.-]{2,32}$/.test(username)) return json({ error: '用户名格式不正确' }, 400);
    if (password.length < 8) return json({ error: '密码至少 8 位' }, 400);
    const { hash, salt } = await hashPassword(password);
    const r = await env.DB.prepare(
      'INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES(?,?,?,?,?)'
    ).bind(username, display, hash, salt, 'admin').run();
    const cookie = await createSession(env, r.meta.last_row_id);
    // seed welcome post + tags
    const cover = `${(env.IMG_URL || 'https://img.alay.cc.cd').replace(/\/$/, '')}/covers/welcome.jpg`;
    const post = await env.DB.prepare(
      `INSERT INTO posts(slug,title,summary,content_md,cover_url,category,author_id,status,pinned,published_at)
       VALUES(?,?,?,?,?,?,?,?,1,datetime('now'))`
    ).bind('welcome', '新站开张', 'GitHub 存代码，Cloudflare Pages 发布，D1 存文章，R2 存图片。',
      '这是新 Blog 的第一篇文章。\n\n## 这套结构\n\n- 代码在 GitHub，推送后 Cloudflare Pages 自动发布。\n- 文章、标签、用户存在 D1，发文即时生效。\n- 图片存放在 R2，通过 img.alay.cc.cd 访问。\n\n登录后在前台就能写文章、管理标签和用户。',
      cover, '随笔', r.meta.last_row_id, 'published').run();
    const tagIds = await ensureTags(env, ['Blog', 'Cloudflare']);
    for (const tid of tagIds) {
      await env.DB.prepare('INSERT OR IGNORE INTO post_tags(post_id, tag_id) VALUES(?,?)').bind(post.meta.last_row_id, tid).run();
    }
    return json({ ok: true }, 200, { 'set-cookie': cookie });
  }

  if (a === 'login' && method === 'POST') {
    const body = await readJson(request);
    const u = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(String(body.username || '').trim()).first();
    if (!u || u.disabled) return json({ error: '用户名或密码不正确' }, 401);
    const { hash } = await hashPassword(String(body.password || ''), u.password_salt);
    if (!timingSafeEq(hash, u.password_hash)) return json({ error: '用户名或密码不正确' }, 401);
    const cookie = await createSession(env, u.id);
    return json({ ok: true, user: { id: u.id, username: u.username, display_name: u.display_name, role: u.role } }, 200, { 'set-cookie': cookie });
  }
  if (a === 'logout' && method === 'POST') {
    const cookie = request.headers.get('cookie') || '';
    const m = cookie.match(/(?:^|;\s*)session=([^;]+)/);
    if (m) {
      const hash = await sha256Hex(decodeURIComponent(m[1]));
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    }
    return json({ ok: true }, 200, { 'set-cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' });
  }
  if (a === 'me' && method === 'GET') return json({ user: user || null });
  if (user && user.must_change_password && a !== 'profile' && a !== 'logout') {
    return json({ error: '请先修改默认密码' }, 403);
  }

  if (a === 'preview' && method === 'POST') {
    const err = requireUser(user); if (err) return err;
    const body = await readJson(request);
    return json({ html: renderMarkdown(String(body.content_md || '')) });
  }

  // Posts
  if (a === 'posts' && !b && method === 'GET') {
    const err = requireUser(user); if (err) return err;
    const where = user.role === 'admin' ? '1=1' : 'p.author_id = ?';
    const binds = user.role === 'admin' ? [] : [user.id];
    const rows = await env.DB.prepare(
      `SELECT p.id,p.slug,p.title,p.category,p.status,p.pinned,p.views,p.published_at,p.updated_at,u.display_name AS author_name
       FROM posts p JOIN users u ON u.id=p.author_id WHERE ${where} ORDER BY p.updated_at DESC`
    ).bind(...binds).all();
    return json({ posts: rows.results || [] });
  }
  if (a === 'posts' && !b && method === 'POST') {
    const err = requireUser(user); if (err) return err;
    const body = await readJson(request);
    const title = String(body.title || '').trim().slice(0, 200);
    if (!title) return json({ error: '标题不能为空' }, 400);
    const status = ['published', 'draft', 'private'].includes(body.status) ? body.status : 'published';
    const slug = await uniqueSlug(env, body.slug || title);
    const r = await env.DB.prepare(
      `INSERT INTO posts(slug,title,summary,content_md,cover_url,category,author_id,status,pinned,published_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`
    ).bind(slug, title, String(body.summary || '').slice(0, 500), String(body.content_md || ''),
      String(body.cover_url || '').slice(0, 500), String(body.category || '未分类').trim().slice(0, 40) || '未分类',
      user.id, status, body.pinned && user.role === 'admin' ? 1 : 0,
      status === 'published' ? nowSql() : null).run();
    const tagIds = await ensureTags(env, body.tags || []);
    for (const tid of tagIds) await env.DB.prepare('INSERT OR IGNORE INTO post_tags(post_id,tag_id) VALUES(?,?)').bind(r.meta.last_row_id, tid).run();
    return json({ ok: true, id: r.meta.last_row_id, slug });
  }
  if (a === 'posts' && b) {
    const err = requireUser(user); if (err) return err;
    const id = parseInt(b, 10);
    const p = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
    if (!p) return json({ error: '文章不存在' }, 404);
    if (user.role !== 'admin' && p.author_id !== user.id) return json({ error: '只能管理自己的文章' }, 403);
    if (method === 'GET') {
      const tagMap = await tagsForPosts(env, [id]);
      return json({ post: { ...p, tags: (tagMap.get(id) || []).map((t) => t.name) } });
    }
    if (method === 'PUT') {
      const body = await readJson(request);
      const title = String(body.title || '').trim().slice(0, 200);
      if (!title) return json({ error: '标题不能为空' }, 400);
      const status = ['published', 'draft', 'private'].includes(body.status) ? body.status : p.status;
      const slug = body.slug && slugify(body.slug) !== p.slug ? await uniqueSlug(env, body.slug, id) : p.slug;
      const publishedAt = status === 'published' ? (p.published_at || nowSql()) : p.published_at;
      await env.DB.prepare(
        `UPDATE posts SET slug=?,title=?,summary=?,content_md=?,cover_url=?,category=?,status=?,pinned=?,published_at=?,updated_at=datetime('now') WHERE id=?`
      ).bind(slug, title, String(body.summary || '').slice(0, 500), String(body.content_md || ''),
        String(body.cover_url || '').slice(0, 500), String(body.category || '未分类').trim().slice(0, 40) || '未分类',
        status, body.pinned && user.role === 'admin' ? 1 : (user.role === 'admin' ? 0 : p.pinned), publishedAt, id).run();
      await env.DB.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(id).run();
      const tagIds = await ensureTags(env, body.tags || []);
      for (const tid of tagIds) await env.DB.prepare('INSERT OR IGNORE INTO post_tags(post_id,tag_id) VALUES(?,?)').bind(id, tid).run();
      return json({ ok: true, slug });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(id).run();
      await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  // Tags
  if (a === 'tags' && !b && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT t.id,t.name,t.slug,COUNT(pt.post_id) AS c FROM tags t LEFT JOIN post_tags pt ON pt.tag_id=t.id GROUP BY t.id ORDER BY t.name`
    ).all();
    return json({ tags: rows.results || [] });
  }
  if (a === 'tags' && !b && method === 'POST') {
    const err = requireAdmin(user); if (err) return err;
    const body = await readJson(request);
    const name = String(body.name || '').trim().slice(0, 40);
    if (!name) return json({ error: '标签名不能为空' }, 400);
    const ids = await ensureTags(env, [name]);
    return json({ ok: true, id: ids[0] });
  }
  if (a === 'tags' && b) {
    const err = requireAdmin(user); if (err) return err;
    const id = parseInt(b, 10);
    if (method === 'PUT') {
      const body = await readJson(request);
      const name = String(body.name || '').trim().slice(0, 40);
      if (!name) return json({ error: '标签名不能为空' }, 400);
      const dup = await env.DB.prepare('SELECT id FROM tags WHERE (name=? OR slug=?) AND id!=?').bind(name, slugify(name), id).first();
      if (dup) return json({ error: '标签已存在' }, 409);
      await env.DB.prepare('UPDATE tags SET name=?, slug=? WHERE id=?').bind(name, slugify(name), id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM post_tags WHERE tag_id=?').bind(id).run();
      await env.DB.prepare('DELETE FROM tags WHERE id=?').bind(id).run();
      return json({ ok: true });
    }
  }

  // Categories (for editor datalist)
  if (a === 'categories' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT DISTINCT category FROM posts ORDER BY category').all();
    return json({ categories: (rows.results || []).map((r) => r.category) });
  }

  // Users (admin only)
  if (a === 'users' && !b && method === 'GET') {
    const err = requireAdmin(user); if (err) return err;
    const rows = await env.DB.prepare(
      `SELECT u.id,u.username,u.display_name,u.role,u.disabled,u.created_at,
       (SELECT COUNT(*) FROM posts p WHERE p.author_id=u.id) AS post_count
       FROM users u ORDER BY u.id`
    ).all();
    return json({ users: rows.results || [] });
  }
  if (a === 'users' && !b && method === 'POST') {
    const err = requireAdmin(user); if (err) return err;
    const body = await readJson(request);
    const username = String(body.username || '').trim();
    const display = String(body.display_name || username).trim().slice(0, 40);
    const password = String(body.password || '');
    const role = body.role === 'admin' ? 'admin' : 'author';
    if (!/^[A-Za-z0-9_.-]{2,32}$/.test(username)) return json({ error: '用户名格式不正确' }, 400);
    if (password.length < 8) return json({ error: '密码至少 8 位' }, 400);
    const exists = await env.DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
    if (exists) return json({ error: '用户名已存在' }, 409);
    const { hash, salt } = await hashPassword(password);
    const r = await env.DB.prepare('INSERT INTO users(username,display_name,password_hash,password_salt,role) VALUES(?,?,?,?,?)')
      .bind(username, display, hash, salt, role).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (a === 'users' && b) {
    const err = requireAdmin(user); if (err) return err;
    const id = parseInt(b, 10);
    const target = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
    if (!target) return json({ error: '用户不存在' }, 404);
    if (method === 'PUT') {
      const body = await readJson(request);
      const role = body.role === 'admin' ? 'admin' : 'author';
      const disabled = body.disabled ? 1 : 0;
      if (id === user.id && (role !== 'admin' || disabled)) return json({ error: '不能降级或禁用自己' }, 400);
      if (target.role === 'admin' && role !== 'admin') {
        const c = await env.DB.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND disabled=0").first();
        if (c.c <= 1) return json({ error: '至少保留一个 admin' }, 400);
      }
      await env.DB.prepare("UPDATE users SET display_name=?, role=?, disabled=?, updated_at=datetime('now') WHERE id=?")
        .bind(String(body.display_name || target.display_name).trim().slice(0, 40), role, disabled, id).run();
      if (body.password) {
        if (String(body.password).length < 8) return json({ error: '密码至少 8 位' }, 400);
        const { hash, salt } = await hashPassword(String(body.password));
        await env.DB.prepare('UPDATE users SET password_hash=?, password_salt=? WHERE id=?').bind(hash, salt, id).run();
        await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id).run();
      }
      if (disabled) await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      if (id === user.id) return json({ error: '不能删除自己' }, 400);
      const pc = await env.DB.prepare('SELECT COUNT(*) AS c FROM posts WHERE author_id=?').bind(id).first();
      if (pc.c > 0) return json({ error: `该用户还有 ${pc.c} 篇文章，请先转移或删除文章，或禁用账号` }, 409);
      await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id).run();
      await env.DB.prepare('DELETE FROM users WHERE id=?').bind(id).run();
      return json({ ok: true });
    }
  }

  // Upload image to R2
  if (a === 'upload' && method === 'POST') {
    const err = requireUser(user); if (err) return err;
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return json({ error: '没有文件' }, 400);
    const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg' };
    const ext = types[file.type];
    if (!ext) return json({ error: '只支持 jpg/png/webp/gif/avif/svg 图片' }, 400);
    if (file.size > 10 * 1024 * 1024) return json({ error: '图片不能超过 10MB' }, 400);
    const d = new Date();
    const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${randHex(8)}.${ext}`;
    await env.IMAGES.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
    const url = `${(env.IMG_URL || 'https://img.alay.cc.cd').replace(/\/$/, '')}/${key}`;
    const r = await env.DB.prepare('INSERT INTO images(r2_key,url,uploader_id,size,content_type) VALUES(?,?,?,?,?)')
      .bind(key, url, user.id, file.size, file.type).run();
    return json({ ok: true, id: r.meta.last_row_id, url, key });
  }
  if (a === 'images' && !b && method === 'GET') {
    const err = requireUser(user); if (err) return err;
    const where = user.role === 'admin' ? '1=1' : 'i.uploader_id = ?';
    const binds = user.role === 'admin' ? [] : [user.id];
    const rows = await env.DB.prepare(
      `SELECT i.*, u.display_name AS uploader_name FROM images i LEFT JOIN users u ON u.id=i.uploader_id
       WHERE ${where} ORDER BY i.id DESC LIMIT 200`
    ).bind(...binds).all();
    return json({ images: rows.results || [] });
  }
  if (a === 'images' && b && method === 'DELETE') {
    const err = requireUser(user); if (err) return err;
    const img = await env.DB.prepare('SELECT * FROM images WHERE id=?').bind(parseInt(b, 10)).first();
    if (!img) return json({ error: '图片不存在' }, 404);
    if (user.role !== 'admin' && img.uploader_id !== user.id) return json({ error: '只能删除自己的图片' }, 403);
    await env.IMAGES.delete(img.r2_key);
    await env.DB.prepare('DELETE FROM images WHERE id=?').bind(img.id).run();
    return json({ ok: true });
  }

  // Settings (admin)
  if (a === 'settings' && method === 'GET') {
    const err = requireAdmin(user); if (err) return err;
    return json({ settings: await getSettings(env) });
  }
  if (a === 'settings' && method === 'PUT') {
    const err = requireAdmin(user); if (err) return err;
    const body = await readJson(request);
    for (const k of ['site_name', 'site_description', 'about']) {
      if (body[k] !== undefined) {
        await env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
          .bind(k, String(body[k]).slice(0, 2000)).run();
      }
    }
    return json({ ok: true });
  }

  // Profile
  if (a === 'profile' && method === 'PUT') {
    const err = requireUser(user); if (err) return err;
    const body = await readJson(request);
    if (body.display_name) {
      await env.DB.prepare("UPDATE users SET display_name=?, updated_at=datetime('now') WHERE id=?")
        .bind(String(body.display_name).trim().slice(0, 40), user.id).run();
    }
    if (body.new_password) {
      const me = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(user.id).first();
      const { hash } = await hashPassword(String(body.old_password || ''), me.password_salt);
      if (!timingSafeEq(hash, me.password_hash)) return json({ error: '原密码不正确' }, 401);
      if (String(body.new_password).length < 8) return json({ error: '新密码至少 8 位' }, 400);
      const np = await hashPassword(String(body.new_password));
      await env.DB.prepare('UPDATE users SET password_hash=?, password_salt=?, must_change_password=0 WHERE id=?').bind(np.hash, np.salt, user.id).run();
    }
    return json({ ok: true });
  }

  return json({ error: '接口不存在' }, 404);
}

// ---------- Router ----------
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  try {
    const settings = await getSettings(env);
    const user = await currentUser(request, env);
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);

    if (parts[0] === 'api') return await api(request, env, user, parts.slice(1));
    if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });

    // First-run: no users yet -> setup (except setup page itself)
    const uc = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
    if (uc.c === 0 && path !== '/setup') return redirect('/setup');

    if (path === '/') return await homePage(env, settings, user, url);
    if (path === '/setup') return await setupPage(env, settings, user);
    if (path === '/login') return loginPage(settings, user);
    if (path === '/admin') return adminPage(settings, user);
    if (path === '/archive') return await archivePage(env, settings, user);
    if (path === '/categories') return await categoriesPage(env, settings, user);
    if (path === '/tags') return await tagsPage(env, settings, user);
    if (path === '/about') {
      return html(layout({ settings, user, title: '关于', active: 'about',
        content: `<article class="post"><h1>关于</h1><div class="post-body">${renderMarkdown(settings.about || '')}</div></article>` }));
    }
    if (path === '/rss.xml') return await rss(env, settings);
    if (path === '/sitemap.xml') return await sitemap(env);
    if (path === '/robots.txt') {
      return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${(env.SITE_URL || 'https://alay.cc.cd')}/sitemap.xml\n`,
        { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (parts[0] === 'post' && parts[1]) return await postPage(env, settings, user, parts[1]);
    if (parts[0] === 'category' && parts[1]) return await filteredList(env, settings, user, url, 'category', parts[1]);
    if (parts[0] === 'tag' && parts[1]) return await filteredList(env, settings, user, url, 'tag', parts[1]);
    return notFound(settings, user);
  } catch (e) {
    console.error(e);
    if (path.startsWith('/api/')) return json({ error: '服务器错误：' + (e.message || e) }, 500);
    return new Response('服务器错误：' + esc(e.message || String(e)), { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}
