# Wonderland V7 · GitHub Pages 部署说明

## 部署地址

- 正式站点：https://shuguocheng9.github.io/wonderland/
- 仓库：https://github.com/shuguocheng9/wonderland
- 分支分工：`main` 放源码，`gh-pages` 放构建产物（纯静态，无后端）。

## 唯一一处配置改动（相对于 handoff/v7）

`vite.config.ts` 增加了：

```ts
base: '/wonderland/'
```

原因：GitHub Pages 项目站点不是域名根目录，而是 `/wonderland/` 子路径。若保持默认 `base: '/'`，
构建出的 `index.html` 会引用 `/assets/index-xxx.js`，浏览器会去 `https://shuguocheng9.github.io/assets/...`
取文件并 404，页面白屏。改为 `/wonderland/` 后所有 JS / CSS / 图片（含 `public/assets/scene/*.webp`）
都会带该前缀。

业务代码零改动；源码里没有硬编码的 `/assets/...` 运行期路径（场景贴图走 ESM import，
由 Vite 统一加前缀），因此不需要 `import.meta.env.BASE_URL` 补丁。

## 本地构建 / 预览

```bash
npm ci
npm run build          # 产物 dist/
npm run preview        # 注意：preview 会按 base 挂到 /wonderland/ 下
```

验证产物前缀：

```bash
grep -o '/wonderland/assets/[^"]*' dist/index.html | head
```

## 发布流程

```bash
npm run build
# 将 dist/ 内容推送到 gh-pages 分支（推荐用 git worktree 或 gh-pages 工具）
git subtree push --prefix dist origin gh-pages
```

在仓库 Settings → Pages 中选择 `gh-pages` 分支根目录 `/`。

## 路由说明

站点是**状态机驱动**的单页 3D 场景，不使用多级 URL 路由（没有 `/library/xxx` 这类深层链接），
因此不需要 404.html SPA 回退；只要 `index.html` 可访问即可，刷新首页不会 404。
