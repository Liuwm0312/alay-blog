'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: opts.body && !(opts.body instanceof FormData) ? { 'content-type': 'application/json' } : undefined,
    body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}
function msg(el, text, ok = false) { if (el) { el.textContent = text; el.classList.toggle('ok', ok); } }

// logout
$$('[data-logout]').forEach((b) => b.addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  location.href = '/';
}));

// setup
const setupForm = $('#setup-form');
if (setupForm) setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(setupForm);
  if (f.get('password') !== f.get('password2')) return msg($('#setup-msg'), '两次密码不一致');
  try {
    await api('/api/setup', { method: 'POST', body: { username: f.get('username'), display_name: f.get('display_name'), password: f.get('password') } });
    location.href = '/admin';
  } catch (err) { msg($('#setup-msg'), err.message); }
});

// login
const loginForm = $('#login-form');
if (loginForm) loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(loginForm);
  try {
    await api('/api/login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } });
    location.href = '/admin';
  } catch (err) { msg($('#login-msg'), err.message); }
});

// force change default password
const forceForm = $('#force-password-form');
if (forceForm) forceForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(forceForm);
  if (f.get('new_password') !== f.get('new_password2')) return msg($('#force-msg'), '两次新密码不一致');
  try {
    await api('/api/profile', { method: 'PUT', body: { old_password: f.get('old_password'), new_password: f.get('new_password') } });
    location.href = '/admin';
  } catch (err) { msg($('#force-msg'), err.message); }
});

// ---------- Admin ----------
const adminRoot = $('.admin');
if (adminRoot) {
  const isAdmin = adminRoot.dataset.role === 'admin';
  let editingId = null;

  function showTab(name) {
    $$('.admin-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $$('.admin-panel').forEach((p) => { p.hidden = p.id !== `tab-${name}`; });
    if (name === 'posts') loadPosts();
    if (name === 'write') loadEditor();
    if (name === 'tags') loadTags();
    if (name === 'users') loadUsers();
    if (name === 'images') loadImages();
    if (name === 'settings') loadSettings();
    if (name === 'profile') loadProfile();
  }
  $$('.admin-tab').forEach((t) => t.addEventListener('click', () => { location.hash = t.dataset.tab; }));
  function route() {
    const h = location.hash.replace('#', '') || 'posts';
    if (h.startsWith('edit-')) { editingId = parseInt(h.slice(5), 10); showTab('write'); return; }
    if (h === 'write') editingId = null;
    showTab(['posts', 'write', 'tags', 'users', 'images', 'settings', 'profile'].includes(h) ? h : 'posts');
  }
  window.addEventListener('hashchange', route);

  async function loadPosts() {
    const el = $('#tab-posts');
    el.innerHTML = '<p class="muted">加载中…</p>';
    try {
      const { posts } = await api('/api/posts');
      const statusLabel = { published: '已发布', draft: '草稿', private: '私密' };
      el.innerHTML = `<div class="toolbar-row"><h2 style="margin:0">文章（${posts.length}）</h2>
        <a class="btn primary" href="#write">＋ 写文章</a></div>
        ${posts.length ? `<table class="list"><thead><tr><th>标题</th><th class="hide-m">作者</th><th class="hide-m">分类</th><th>状态</th><th class="hide-m">阅读</th><th class="hide-m">更新</th><th>操作</th></tr></thead>
        <tbody>${posts.map((p) => `<tr>
          <td>${p.pinned ? '<span class="badge pin">置顶</span>' : ''}<a href="/post/${esc(p.slug)}" target="_blank">${esc(p.title)}</a></td>
          <td class="hide-m">${esc(p.author_name)}</td><td class="hide-m">${esc(p.category)}</td>
          <td><span class="status ${p.status}">${statusLabel[p.status]}</span></td>
          <td class="hide-m">${p.views}</td><td class="hide-m">${esc(String(p.updated_at).slice(0, 10))}</td>
          <td><div class="row-actions"><a class="btn small" href="#edit-${p.id}">编辑</a>
          <button class="btn small danger" data-del-post="${p.id}" data-title="${esc(p.title)}">删除</button></div></td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">还没有文章。</div>'}`;
      $$('[data-del-post]', el).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm(`删除文章「${b.dataset.title}」？不可恢复。`)) return;
        await api(`/api/posts/${b.dataset.delPost}`, { method: 'DELETE' });
        loadPosts();
      }));
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadEditor() {
    const el = $('#tab-write');
    el.innerHTML = '<p class="muted">加载中…</p>';
    let post = { title: '', slug: '', summary: '', content_md: '', cover_url: '', category: '', tags: [], status: 'published', pinned: 0 };
    try {
      const [{ tags }, { categories }] = await Promise.all([api('/api/tags'), api('/api/categories')]);
      if (editingId) post = (await api(`/api/posts/${editingId}`)).post;
      el.innerHTML = `<h2>${editingId ? '编辑文章' : '写文章'}</h2>
      <form id="post-form">
        <label>标题<input name="title" required maxlength="200" value="${esc(post.title)}"></label>
        <div class="grid2">
          <label>分类<input name="category" list="cat-list" value="${esc(post.category)}" placeholder="未分类">
            <datalist id="cat-list">${categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
          <label>标签（逗号分隔）<input name="tags" list="tag-list" value="${esc((post.tags || []).join(', '))}" placeholder="如：技术, Cloudflare">
            <datalist id="tag-list">${tags.map((t) => `<option value="${esc(t.name)}">`).join('')}</datalist></label>
        </div>
        <label>摘要（留空自动截取正文）<textarea name="summary" rows="2" maxlength="500">${esc(post.summary || '')}</textarea></label>
        <div class="grid2">
          <label>封面图片 URL<input name="cover_url" id="cover-url" value="${esc(post.cover_url || '')}" placeholder="https://img.alay.cc.cd/…"></label>
          <label>上传封面<input type="file" id="cover-file" accept="image/*"></label>
        </div>
        <div class="editor-tools">
          <button type="button" class="btn small" data-md="h">标题</button>
          <button type="button" class="btn small" data-md="b">加粗</button>
          <button type="button" class="btn small" data-md="code">代码块</button>
          <button type="button" class="btn small" data-md="link">链接</button>
          <label class="btn small" style="margin:0">插入图片<input type="file" id="md-img" accept="image/*" hidden></label>
          <button type="button" class="btn small" id="preview-btn">预览</button>
        </div>
        <label>正文（Markdown）<textarea name="content_md" id="content-md" class="md" placeholder="开始写作…">${esc(post.content_md || '')}</textarea></label>
        <div id="preview" class="preview post-body" hidden></div>
        <div class="grid2">
          <label>状态<select name="status">
            <option value="published" ${post.status === 'published' ? 'selected' : ''}>发布</option>
            <option value="draft" ${post.status === 'draft' ? 'selected' : ''}>草稿</option>
            <option value="private" ${post.status === 'private' ? 'selected' : ''}>私密</option>
          </select></label>
          <label>Slug（留空按标题生成）<input name="slug" value="${esc(post.slug || '')}"></label>
        </div>
        ${isAdmin ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="pinned" style="width:auto;margin:0" ${post.pinned ? 'checked' : ''}>置顶</label>` : ''}
        <div class="row-actions" style="margin-top:8px">
          <button class="btn primary" type="submit">${editingId ? '保存' : '发布'}</button>
          <a class="btn" href="#posts">返回列表</a>
        </div>
        <p class="form-msg" id="post-msg"></p>
      </form>`;
      const ta = $('#content-md', el);
      const insert = (text) => { const s = ta.selectionStart; ta.setRangeText(text, s, ta.selectionEnd, 'end'); ta.focus(); };
      $$('[data-md]', el).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.md;
        if (k === 'h') insert('\n## 小标题\n');
        if (k === 'b') insert('**加粗**');
        if (k === 'code') insert('\n```\ncode\n```\n');
        if (k === 'link') insert('[链接文字](https://)');
      }));
      async function upload(file) {
        const fd = new FormData(); fd.append('file', file);
        return (await api('/api/upload', { method: 'POST', body: fd })).url;
      }
      $('#md-img', el).addEventListener('change', async (e) => {
        const file = e.target.files[0]; if (!file) return;
        msg($('#post-msg', el), '图片上传中…', true);
        try { insert(`\n![${file.name}](${await upload(file)})\n`); msg($('#post-msg', el), '图片已插入', true); }
        catch (err) { msg($('#post-msg', el), err.message); }
        e.target.value = '';
      });
      $('#cover-file', el).addEventListener('change', async (e) => {
        const file = e.target.files[0]; if (!file) return;
        msg($('#post-msg', el), '封面上传中…', true);
        try { $('#cover-url', el).value = await upload(file); msg($('#post-msg', el), '封面已上传', true); }
        catch (err) { msg($('#post-msg', el), err.message); }
        e.target.value = '';
      });
      $('#preview-btn', el).addEventListener('click', async () => {
        const box = $('#preview', el);
        if (!box.hidden) { box.hidden = true; return; }
        const { html } = await api('/api/preview', { method: 'POST', body: { content_md: ta.value } });
        box.innerHTML = html || '<p class="muted">（空）</p>';
        box.hidden = false;
      });
      $('#post-form', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const body = {
          title: f.get('title'), category: f.get('category'), summary: f.get('summary'),
          cover_url: f.get('cover_url'), content_md: f.get('content_md'), status: f.get('status'),
          slug: f.get('slug'), pinned: !!f.get('pinned'),
          tags: String(f.get('tags') || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        };
        try {
          if (editingId) await api(`/api/posts/${editingId}`, { method: 'PUT', body });
          else await api('/api/posts', { method: 'POST', body });
          editingId = null; location.hash = 'posts';
        } catch (err) { msg($('#post-msg', el), err.message); }
      });
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadTags() {
    const el = $('#tab-tags');
    el.innerHTML = '<p class="muted">加载中…</p>';
    try {
      const { tags } = await api('/api/tags');
      el.innerHTML = `<h2>标签管理</h2>
      ${isAdmin ? `<form id="tag-add" class="inline-form" style="margin-bottom:16px">
        <label>新标签<input name="name" required maxlength="40" placeholder="标签名"></label>
        <button class="btn primary" type="submit">添加</button></form>` : '<p class="muted">标签由 admin 管理；写文章时输入新标签会自动创建。</p>'}
      <p class="form-msg" id="tag-msg"></p>
      ${tags.length ? `<table class="list"><thead><tr><th>标签</th><th>文章数</th>${isAdmin ? '<th>操作</th>' : ''}</tr></thead>
      <tbody>${tags.map((t) => `<tr><td><a href="/tag/${esc(t.slug)}" target="_blank">#${esc(t.name)}</a></td><td>${t.c}</td>
      ${isAdmin ? `<td><div class="row-actions">
        <button class="btn small" data-rename-tag="${t.id}" data-name="${esc(t.name)}">改名</button>
        <button class="btn small danger" data-del-tag="${t.id}" data-name="${esc(t.name)}">删除</button></div></td>` : ''}</tr>`).join('')}
      </tbody></table>` : '<div class="empty">暂无标签。</div>'}`;
      const addForm = $('#tag-add', el);
      if (addForm) addForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await api('/api/tags', { method: 'POST', body: { name: new FormData(addForm).get('name') } }); loadTags(); }
        catch (err) { msg($('#tag-msg', el), err.message); }
      });
      $$('[data-rename-tag]', el).forEach((b) => b.addEventListener('click', async () => {
        const name = prompt('新标签名', b.dataset.name);
        if (!name || name === b.dataset.name) return;
        try { await api(`/api/tags/${b.dataset.renameTag}`, { method: 'PUT', body: { name } }); loadTags(); }
        catch (err) { msg($('#tag-msg', el), err.message); }
      }));
      $$('[data-del-tag]', el).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm(`删除标签「${b.dataset.name}」？文章本身不受影响。`)) return;
        await api(`/api/tags/${b.dataset.delTag}`, { method: 'DELETE' }); loadTags();
      }));
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadUsers() {
    const el = $('#tab-users');
    if (!el) return;
    el.innerHTML = '<p class="muted">加载中…</p>';
    try {
      const { users } = await api('/api/users');
      el.innerHTML = `<h2>用户管理</h2>
      <form id="user-add" style="margin-bottom:20px">
        <div class="grid2">
          <label>用户名<input name="username" required pattern="[A-Za-z0-9_.-]{2,32}"></label>
          <label>显示名<input name="display_name" maxlength="40"></label>
          <label>初始密码<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
          <label>角色<select name="role"><option value="author">作者</option><option value="admin">admin</option></select></label>
        </div>
        <button class="btn primary" type="submit">创建用户</button>
        <p class="form-msg" id="user-msg"></p>
      </form>
      <table class="list"><thead><tr><th>用户</th><th>角色</th><th class="hide-m">文章</th><th>状态</th><th class="hide-m">创建</th><th>操作</th></tr></thead>
      <tbody>${users.map((u) => `<tr>
        <td><strong>${esc(u.display_name)}</strong><br><small class="muted">${esc(u.username)}</small></td>
        <td>${esc(u.role)}</td><td class="hide-m">${u.post_count}</td>
        <td>${u.disabled ? '<span class="status private">已禁用</span>' : '<span class="status">正常</span>'}</td>
        <td class="hide-m">${esc(String(u.created_at).slice(0, 10))}</td>
        <td><div class="row-actions">
          <button class="btn small" data-edit-user="${u.id}">编辑</button>
          <button class="btn small danger" data-del-user="${u.id}" data-name="${esc(u.username)}">删除</button>
        </div></td></tr>`).join('')}</tbody></table>
      <div id="user-edit"></div>`;
      $('#user-add', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          await api('/api/users', { method: 'POST', body: { username: f.get('username'), display_name: f.get('display_name'), password: f.get('password'), role: f.get('role') } });
          loadUsers();
        } catch (err) { msg($('#user-msg', el), err.message); }
      });
      $$('[data-del-user]', el).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm(`删除用户「${b.dataset.name}」？`)) return;
        try { await api(`/api/users/${b.dataset.delUser}`, { method: 'DELETE' }); loadUsers(); }
        catch (err) { msg($('#user-msg', el), err.message); }
      }));
      $$('[data-edit-user]', el).forEach((b) => b.addEventListener('click', () => {
        const u = users.find((x) => x.id === Number(b.dataset.editUser));
        const box = $('#user-edit', el);
        box.innerHTML = `<h2 style="margin-top:22px">编辑 ${esc(u.username)}</h2>
        <form id="user-edit-form"><div class="grid2">
          <label>显示名<input name="display_name" value="${esc(u.display_name)}" maxlength="40"></label>
          <label>角色<select name="role">
            <option value="author" ${u.role === 'author' ? 'selected' : ''}>作者</option>
            <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option></select></label>
          <label>重置密码（留空不改）<input name="password" type="password" minlength="8" autocomplete="new-password"></label>
          <label style="display:flex;gap:8px;align-items:center;padding-top:26px">
            <input type="checkbox" name="disabled" style="width:auto;margin:0" ${u.disabled ? 'checked' : ''}>禁用账号</label>
        </div>
        <button class="btn primary" type="submit">保存</button>
        <p class="form-msg" id="user-edit-msg"></p></form>`;
        box.scrollIntoView({ behavior: 'smooth' });
        $('#user-edit-form', box).addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = new FormData(e.target);
          try {
            await api(`/api/users/${u.id}`, { method: 'PUT', body: { display_name: f.get('display_name'), role: f.get('role'), disabled: !!f.get('disabled'), password: f.get('password') || undefined } });
            loadUsers();
          } catch (err) { msg($('#user-edit-msg', box), err.message); }
        });
      }));
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadImages() {
    const el = $('#tab-images');
    el.innerHTML = '<p class="muted">加载中…</p>';
    try {
      const { images } = await api('/api/images');
      el.innerHTML = `<div class="toolbar-row"><h2 style="margin:0">图片（R2）</h2>
        <label class="btn primary" style="margin:0">上传图片<input type="file" id="img-upload" accept="image/*" hidden></label></div>
        <p class="form-msg" id="img-msg"></p>
        ${images.length ? `<div class="img-grid">${images.map((i) => `<div class="img-item">
          <a href="${esc(i.url)}" target="_blank"><img src="${esc(i.url)}" alt="" loading="lazy"></a>
          <div class="img-meta">${esc(i.r2_key)}<br>${(i.size / 1024).toFixed(0)} KB${i.uploader_name ? ' · ' + esc(i.uploader_name) : ''}</div>
          <div class="row-actions"><button class="btn small" data-copy="${esc(i.url)}">复制链接</button>
          <button class="btn small danger" data-del-img="${i.id}">删除</button></div></div>`).join('')}</div>`
        : '<div class="empty">还没有上传过图片。写文章时插入图片也会出现在这里。</div>'}`;
      $('#img-upload', el).addEventListener('change', async (e) => {
        const file = e.target.files[0]; if (!file) return;
        msg($('#img-msg', el), '上传中…', true);
        try {
          const fd = new FormData(); fd.append('file', file);
          await api('/api/upload', { method: 'POST', body: fd }); loadImages();
        } catch (err) { msg($('#img-msg', el), err.message); }
      });
      $$('[data-copy]', el).forEach((b) => b.addEventListener('click', async () => {
        await navigator.clipboard.writeText(b.dataset.copy).catch(() => {});
        b.textContent = '已复制'; setTimeout(() => { b.textContent = '复制链接'; }, 1500);
      }));
      $$('[data-del-img]', el).forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('删除这张图片？引用它的文章会裂图。')) return;
        await api(`/api/images/${b.dataset.delImg}`, { method: 'DELETE' }); loadImages();
      }));
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadSettings() {
    const el = $('#tab-settings');
    if (!el) return;
    try {
      const { settings } = await api('/api/settings');
      el.innerHTML = `<h2>站点设置</h2><form id="settings-form">
        <label>站点名<input name="site_name" value="${esc(settings.site_name || '')}" maxlength="60"></label>
        <label>站点描述<input name="site_description" value="${esc(settings.site_description || '')}" maxlength="200"></label>
        <label>关于页（Markdown）<textarea name="about" rows="8">${esc(settings.about || '')}</textarea></label>
        <button class="btn primary" type="submit">保存</button>
        <p class="form-msg" id="settings-msg"></p></form>`;
      $('#settings-form', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          await api('/api/settings', { method: 'PUT', body: { site_name: f.get('site_name'), site_description: f.get('site_description'), about: f.get('about') } });
          msg($('#settings-msg', el), '已保存，刷新页面生效', true);
        } catch (err) { msg($('#settings-msg', el), err.message); }
      });
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  async function loadProfile() {
    const el = $('#tab-profile');
    try {
      const { user } = await api('/api/me');
      el.innerHTML = `<h2>我的账号</h2><form id="profile-form">
        <label>用户名<input value="${esc(user.username)}" disabled></label>
        <label>显示名<input name="display_name" value="${esc(user.display_name)}" maxlength="40"></label>
        <div class="grid2">
          <label>原密码<input name="old_password" type="password" autocomplete="current-password"></label>
          <label>新密码（留空不改）<input name="new_password" type="password" minlength="8" autocomplete="new-password"></label>
        </div>
        <button class="btn primary" type="submit">保存</button>
        <p class="form-msg" id="profile-msg"></p></form>`;
      $('#profile-form', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          await api('/api/profile', { method: 'PUT', body: { display_name: f.get('display_name'), old_password: f.get('old_password'), new_password: f.get('new_password') || undefined } });
          msg($('#profile-msg', el), '已保存', true);
        } catch (err) { msg($('#profile-msg', el), err.message); }
      });
    } catch (err) { el.innerHTML = `<p class="form-msg">${esc(err.message)}</p>`; }
  }

  route();
}
