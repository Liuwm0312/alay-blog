# alay-blog

单站 Blog：前台登录发文，带标签管理与用户管理。

## 架构

| 部分 | 服务 |
|---|---|
| 代码 | GitHub `alay2022/alay-blog` |
| 页面 + API | Cloudflare Pages + Pages Functions（`functions/[[path]].js`，SSR） |
| 文章 / 标签 / 用户 | Cloudflare D1 `alay-blog-db` |
| 图片 | Cloudflare R2 `alay-blog-images`，域名 `img.alay.cc.cd` |
| 站点域名 | `alay.cc.cd` |

## 角色

- **admin**：全部文章、标签管理、用户管理、站点设置、置顶。
- **author**：写文章，管理自己的文章和图片。账号由 admin 创建，不开放注册。

## 部署

Cloudflare Pages 连接本仓库后自动发布：

- Build command：留空（无构建步骤）
- Build output directory：`public`
- 绑定：D1 `DB` → `alay-blog-db`，R2 `IMAGES` → `alay-blog-images`
- 环境变量：`SITE_NAME`、`SITE_URL=https://alay.cc.cd`、`IMG_URL=https://img.alay.cc.cd`

数据库初始化后用 `scripts/seed-admin.mjs` 种入默认 admin（首次登录强制改密码）：

```bash
npx wrangler d1 execute alay-blog-db --remote --file=migrations/0001_init.sql
node scripts/seed-admin.mjs '<初始密码>' > /tmp/seed.sql
npx wrangler d1 execute alay-blog-db --remote --file=/tmp/seed.sql
```

若数据库为空、未种入 admin，打开 `https://alay.cc.cd/setup` 也可创建，之后该页自动关闭。

## 本地开发

```bash
npm install
npm run db:local
npm run dev
```
