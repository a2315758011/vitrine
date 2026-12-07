# Vitrine

[English](README.md) · **简体中文**

[![在线体验](https://img.shields.io/badge/Live-felixpy.com%2Fvitrine-111318)](https://felixpy.com/vitrine)
[![CI](https://github.com/felixpy/vitrine/actions/workflows/ci.yml/badge.svg?event=push)](https://github.com/felixpy/vitrine/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/License-MIT-3b5b4c)](LICENSE)
[![Three.js WebGPU](https://img.shields.io/badge/Three.js-WebGPU%20%2B%20TSL-333f55?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![React 19](https://img.shields.io/badge/React-19-244b62?logo=react&logoColor=white)](https://react.dev/)
[![X @gofelixpy](https://img.shields.io/badge/%40gofelixpy-111318?logo=x&logoColor=white)](https://x.com/gofelixpy)

实时 3D 世界，在浏览器中鲜活呈现。**Vitrine** 是一个面向真实用户的交互式 WebGPU 作品集画廊，收录基于 Three.js WebGPU + TSL 构建的实时 3D 场景、程序化材质着色器、镜面反射与 GPU 粒子计算作品。

![Vitrine 交互式 WebGPU 作品集首页，展示豹 2A7V 巷战、不可能之门与独钓寒江雪三件作品](docs/images/vitrine-overview.png)

## 收录作品

- **Leopard 2A7V — Urban Combat（战火断街 · 豹 2A7V）** — 战损夜色十字路口微缩切片，基于 Blender 5.3 Draco GLB 与烘焙 AO/磨损曲率打造豹 2A7V 主战坦克、锯齿碎裂砖墙废墟与 5 层市政路基/排水管网地基剖面，具备装甲跳弹火花、自主 PERI R17 索敌、120mm L/55 主炮后坐力与炮击火球，以及透视水底碎块与黄铜弹壳的 Voronoi 焦散 `TSL reflector()` 弹坑积水。
- **Impossible Portal Station（不可能之门：未知駅）** — 雨夜日本无人车站微缩切片，拥有多层铁路土木地基剖面与铸铁排水/信号管道、道砟蕨草苔藓与雨棚体积光束、有机 `TSL reflector()` 雨水洼涟漪、2 秒红绿铁道信号灯、站台橘猫，以及中央缓慢旋转的明治青铜黄铜双面传送门——通过独立 HDR `RenderTarget` 同时连通雨夜东京丁字路口（立体贩卖机、竹骨红提灯与警车）与金秋京都红叶杉竹鸟居林。
- **Solitary Angler on Snowy River（独钓寒江雪）** — 方正建筑级剖面冬日江湾微缩世界，大熊猫静坐乌篷船头垂钓，旁有灯火江南木屋与 fBM 袅袅炊烟、厚雪压枝的非对称云杉与立于树冠之巅的夜鹭、凿面花岗岩悬崖、岸边蕨类与 5 层山地地质根系剖面、2.1 米深玻璃剖面寒江水体（发光液面弯月线、90° 折射棱边、水下体积丁达尔光束、浅清深浊自然水体吸收与穿透至卵石沉木的夜景 Voronoi 焦散）、锦鲤夜鹭与 65k GPU 落雪。

## 作品集特性

- **悬停自动播放 `.webm` 预览** — 每张卡片默认展示高清 `.webp` 封面，鼠标移入或键盘聚焦即流畅播放实机录制的 VP9 `.webm` 动态片段，并自动适配 `prefers-reduced-motion`。
- **白昼 / 黑夜双主题（Day / Night）** — 顶栏基于 `@ui-sdk/react` `SegmentedControl` 提供丝滑双主题切换，同时每件 3D 作品均配有专属柔和氛围径向棚拍背景。
- **可扩展多标签筛选、即时搜索与 `/skills` 技能页** — 支持可搜索多选标签筛选，按 **`/`** 即时检索作品标题、标签、着色器特性与提示词，或在 `/skills` 页面一键复制 `npx` / Prompt 安装全部开源技能。
- **一键复制实现提示词** — 每件作品均提供精简、可复现的工程实现提示词，可在首页卡片或场景左上角信息浮层中一键复制。
- **沉浸式 3D 交互** — 支持 360° 自由环绕观察、数字键 **`1`–`4`** 切换精选机位、**`M`** 开关程序化 Web Audio 声景、**`Space`** 冻结时间、**`H`** 隐藏界面、**`C`** 展开含图层开关的 Studio Inspector。

## 本地运行

需 Node.js 22+ 与 `pnpm`。

```sh
pnpm install
pnpm dev
```

在支持 WebGPU 的浏览器中打开 `http://localhost:5173/`（Chrome / Edge / Safari Technology Preview，不支持时自动降级 WebGL2）。

## 构建与校验

```sh
pnpm format:check   # Oxfmt 格式校验
pnpm lint           # Oxlint 静态代码检查
pnpm typecheck      # TypeScript 类型检查（前端 + Worker）
pnpm build          # 面向 /vitrine/ 子路径的生产构建 -> dist/
pnpm preview        # 本地预览 dist/
pnpm preview:worker # 本地通过 Wrangler 预览 Cloudflare Worker
pnpm deploy         # 构建并部署至 Cloudflare Workers（felixpy.com/vitrine）
pnpm record:showcase three-snowy-river --handle @gofelixpy  # 锁定 60fps 1080P 视频 -> exports/
```

## 开源 Agent Skills

Vitrine 背后的整套 3D 创作、LookDev 真实感研发、Blender 轻量化管线、Three.js WebGPU/TSL 光学、自然物理声景、实机视觉 QA 与锁定 60fps 虚拟摄影方法论，已沉淀为 **8 个完全通用、脱离具体仓库的英文开源 Agent Skills**，位于 [skills/](skills/README.md)：

```sh
npx skills add felixpy/vitrine
```

安装后只需输入一句话灵感（例如：_“做一个雨夜东京巷口拉面摊的 3D 微缩剖面场景，暖黄灯笼映在湿滑积水上，檐下有只躲雨的猫，配真实雨声”_），入口总控 `vitrine-director` 会按需编排概念立项、真实感标定、资产与实时渲染、截图门禁验收及 1080p60 成片录制。完整能力地图与脚本说明见 [skills/README.md](skills/README.md)。

## 部署到 Cloudflare Workers

项目已在 [wrangler.jsonc](wrangler.jsonc) 与 [worker/index.ts](worker/index.ts) 中预配置好 Cloudflare Workers Static Assets，独立绑定到自定义域名 **`vitrine.felixpy.com`**，并在 `felixpy.com` 主站的 `vercel.json` 中通过两条 rewrite 挂载到 **`https://felixpy.com/vitrine`**（主站继续保持 Vercel 灰云直连，无 SSL 冲突）：

```json
{
  "rewrites": [
    { "source": "/vitrine", "destination": "https://vitrine.felixpy.com/vitrine/" },
    { "source": "/vitrine/:path*", "destination": "https://vitrine.felixpy.com/vitrine/:path*" }
  ]
}
```

```sh
pnpm preview:worker  # 本地验证 Worker：http://localhost:8787/vitrine/
pnpm deploy          # 构建并部署到 Cloudflare Workers
```

推荐使用 **Cloudflare Workers Builds GitHub 授权集成**（无需在 GitHub 配置任何部署密钥或 Token）：在 **Cloudflare Dashboard → Workers & Pages → Create → Import a repository** 直接关联本仓库即可：

- **Production branch**：`main`
- **Build command**：`pnpm run build`
- **Deploy command**：`pnpm exec wrangler deploy`

Cloudflare 会自动读取 [wrangler.jsonc](wrangler.jsonc) 绑定 `vitrine.felixpy.com`，每次推送到 `main` 自动构建上线；也可本地通过浏览器 OAuth 授权后手动发版（`pnpm exec wrangler login && pnpm deploy`）。如需构建到根路径（`/`），可通过 `VITE_BASE_PATH=/ pnpm build` 覆盖。

## 目录结构

| 路径                 | 职责说明                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `src/app/`           | 路由、昼夜主题状态、剪贴板工具与作品注册表                                                                  |
| `src/components/`    | 作品卡片、场景顶栏、毛玻璃 HUD 与 Studio Inspector                                                          |
| `src/engine/`        | WebGPU 视口封装、GLB/WebP 加载器、TSL 光学水体、体积大气与程序化声景引擎                                    |
| `src/pages/`         | 作品集画廊首页、`/skills` 开源技能索引页与全屏场景容器页                                                    |
| `src/scenes/<slug>/` | 独立 3D 作品目录（`meta.ts`、`index.tsx` 与场景着色器逻辑）                                                 |
| `studio/<slug>/`     | Blender 5.x 建模与烘焙脚本，导出 Draco GLB 与 WebP PBR 贴图                                                 |
| `public/assets/`     | 离线加载的 Draco `.glb` 资产与 WebP PBR 贴图集（单场景 `<= 3.0 MB`）                                        |
| `public/previews/`   | 实机录制的 960×600 VP9 `.webm` 预览与 `.webp` 封面                                                          |
| `worker/`            | Cloudflare Worker 入口，负责 `/vitrine` 子路径转发与静态资源缓存策略                                        |
| `skills/`            | 8 个通用英文开源 Agent Skills（概念策划、LookDev 真实感、Blender、WebGPU/TSL、声景、视觉 QA 与 60fps 录屏） |
| `docs/`              | 架构文档（[docs/architecture.md](docs/architecture.md)）与创意路线图（[docs/roadmap.md](docs/roadmap.md)）  |
| `scripts/`           | 新作品脚手架（`create-scene.mjs`）、预览录制与 60fps 高清成片录制脚本                                       |

## 参与贡献

提交 PR 前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)、[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) 与 [AGENTS.md](AGENTS.md)。提交信息与 PR 标题需遵循 [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) 规范。

## 开源协议

基于 [MIT License](LICENSE) 开源 © 2026 [Felix Yang](https://felixpy.com)（[GitHub](https://github.com/felixpy) · [@gofelixpy](https://x.com/gofelixpy)）。
