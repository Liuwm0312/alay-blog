import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'vditor', 'dist');
const dest = path.join(root, 'public', 'js', 'vendor', 'vditor', 'dist');

// 只复制编辑器实际用到的 Vditor 资源（与原站 vendor 范围一致），
// 避免把 mermaid/mathjax/echarts 等 20MB+ 可选渲染器发到 Pages。
const files = [
  'index.css',
  'index.min.js',
  'css/content-theme/ant-design.css',
  'css/content-theme/dark.css',
  'css/content-theme/light.css',
  'css/content-theme/wechat.css',
  'js/i18n/zh_CN.js',
  'js/i18n/en_US.js',
  'js/icons/ant.js',
  'js/icons/material.js',
  'js/lute/lute.min.js',
  'js/highlight.js/highlight.min.js',
  'js/highlight.js/styles/github.min.css',
  'js/highlight.js/LICENSE',
];

await rm(path.join(root, 'public', 'js', 'vendor', 'vditor'), { recursive: true, force: true });
for (const file of files) {
  const to = path.join(dest, file);
  await mkdir(path.dirname(to), { recursive: true });
  await cp(path.join(src, file), to);
}
await cp(path.join(src, 'images'), path.join(dest, 'images'), { recursive: true });
// 默认站点图标（AI 图标）以 base64 存仓库，构建时生成 public/blog-icon.png
const iconB64 = await readFile(path.join(root, 'scripts', 'blog-icon.b64'), 'utf8');
await writeFile(path.join(root, 'public', 'blog-icon.png'), Buffer.from(iconB64, 'base64'));
console.log('Vditor assets copied to public/js/vendor/vditor/dist');
