# Vitrine

[English](README.md) · **简体中文**

[![在线体验](docs/badges/live.svg)](https://felixpy.com/vitrine)
[![CI](https://github.com/felixpy/vitrine/actions/workflows/ci.yml/badge.svg?event=push)](https://github.com/felixpy/vitrine/actions/workflows/ci.yml)
[![Agent Skills](docs/badges/skills.svg)](https://felixpy.com/vitrine/skills)
[![Three.js WebGPU + TSL](docs/badges/threejs.svg)](https://threejs.org/)
[![License: MIT](docs/badges/license.svg)](LICENSE)
[![X @gofelixpy](docs/badges/x.svg)](https://x.com/gofelixpy)

实时 3D 世界，在浏览器中鲜活呈现。**Vitrine** 是一个交互式 WebGPU 作品集画廊，收录基于 Three.js WebGPU + TSL 构建的实时 3D 场景、程序化材质着色器、镜面反射与 GPU 粒子计算作品。

<table>
  <tr>
    <td width="76.6%"><img src="docs/images/vitrine-overview.png" alt="Vitrine 桌面端 WebGPU 作品集画廊" /></td>
    <td width="23.4%"><img src="docs/images/vitrine-mobile.png" alt="Vitrine 移动端 WebGPU 作品集画廊" /></td>
  </tr>
</table>

## 收录作品

| 预览                                                                                                                                                                     | 作品                                                                                                                  | 一句话介绍                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [<img src="docs/previews/three-leopard-battlefield.webp" width="220" alt="战火断街 · 豹 2A7V 动态预览" />](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | [**Leopard 2A7V — Urban Combat（战火断街 · 豹 2A7V）**](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | 夜色断街十字路口，装甲跳弹、120mm 主炮后坐力与钠灯光束交织。     |
| [<img src="docs/previews/three-impossible-portals.webp" width="220" alt="不可能之门：未知駅 动态预览" />](https://felixpy.com/vitrine/scenes/three-impossible-portals)   | [**Impossible Portal Station（不可能之门：未知駅）**](https://felixpy.com/vitrine/scenes/three-impossible-portals)    | 雨夜无人站台中央，缓慢旋转的青铜双面门连通雨夜东京与金秋京都。   |
| [<img src="docs/previews/three-snowy-river.webp" width="220" alt="独钓寒江雪 动态预览" />](https://felixpy.com/vitrine/scenes/three-snowy-river)                         | [**Solitary Angler on Snowy River（独钓寒江雪）**](https://felixpy.com/vitrine/scenes/three-snowy-river)              | 孤舟垂钓的大熊猫漂泊在澄澈寒江上，岸边是灯火江南木屋与雪松悬崖。 |

## 开源 Agent Skills

Vitrine 背后的 3D 创作、LookDev 真实感研发、Blender 5.x 自动化建模、Three.js WebGPU + TSL、程序化 Web Audio 声景、截图门禁视觉 QA 与 60fps 虚拟摄影方法论，已沉淀为 **8 个独立的开源 Agent Skills**（位于 [skills/](skills/README.md)）：

```sh
npx skills add felixpy/vitrine
```

| 技能                                                                       | 角色           | 一句话说明                                                           |
| -------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------- |
| [`vitrine-director`](skills/vitrine-director/SKILL.md)                     | 总控编排       | 按 `sketch` / `ship` / `flagship` 三档路由 3D 创作全流程与质量门禁。 |
| [`vitrine-creative-direction`](skills/vitrine-creative-direction/SKILL.md) | 概念策划       | 将一句话灵感收敛为空间原型、视觉风格与完整的场景 Brief。             |
| [`vitrine-lookdev`](skills/vitrine-lookdev/SKILL.md)                       | 真实感 LookDev | 跨引擎的真实尺度、AgX 曝光、PBR 材质与物理因果实时诊断清单。         |
| [`vitrine-blender`](skills/vitrine-blender/SKILL.md)                       | Blender 5.x    | 无头 Python 建模、Cycles 烘焙、Draco GLB 导出与网格体检脚本。        |
| [`vitrine-threejs-webgpu`](skills/vitrine-threejs-webgpu/SKILL.md)         | WebGPU + TSL   | 节点材质、光学折射水体、体积大气、计算粒子、NPR 与物理交互。         |
| [`vitrine-soundscape`](skills/vitrine-soundscape/SKILL.md)                 | Web Audio      | 零音频文件程序化环境音、卷积混响、拟音与响度母带处理。               |
| [`vitrine-visual-qa`](skills/vitrine-visual-qa/SKILL.md)                   | 视觉 QA        | 截图门禁机位矩阵、直方图与色带自动化审计及 20 分制验收标准。         |
| [`vitrine-cinematography`](skills/vitrine-cinematography/SKILL.md)         | 虚拟摄影       | 镜头光学、Stage Protocol 逐帧录制与锁定 60fps BT.709 视频母带。      |

可在 [felixpy.com/vitrine/skills](https://felixpy.com/vitrine/skills) 在线浏览，或查看 [skills/README.md](skills/README.md) 了解路由流程与内置脚本。

## 本地运行

需 Node.js 22+ 与 `pnpm`。

```sh
pnpm install
pnpm dev
```

在支持 WebGPU 的浏览器中打开 `http://localhost:5173/`（Chrome / Edge / Safari Technology Preview，不支持时自动降级 WebGL2）。

```sh
pnpm format:check   # Oxfmt 格式校验
pnpm lint           # Oxlint 静态代码检查
pnpm typecheck      # TypeScript 类型检查
pnpm build          # 生产构建 -> dist/
```

## 参与贡献与开源协议

提交 PR 前请查阅 [docs/architecture.md](docs/architecture.md)、[CONTRIBUTING.md](CONTRIBUTING.md) 与 [AGENTS.md](AGENTS.md)，提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) 规范。

基于 [MIT License](LICENSE) 开源 © 2026 [Felix Yang](https://felixpy.com)（[GitHub](https://github.com/felixpy) · [@gofelixpy](https://x.com/gofelixpy)）。
