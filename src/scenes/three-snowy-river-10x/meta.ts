import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-snowy-river-10x',
  title: '雪江独钓·十倍江湖',
  category: 'Winter fishing game',
  subtitle: '十倍大的雪江可以撑船探索，玩家周围 5 米实时高性能渲染，钓上你的图鉴。',
  backdropColor: '#162634',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  createdAt: '2026-12-10',
  inspectorDefaultOpen: false,
  tags: ['Game', 'Weather', 'Fishing'],
  prompt:
    '把雪夜江钓扩大 10 倍成为可玩的游戏：126m × 122m 蜿蜒大雪江，撑乌篷船寻找钓点，抛竿等咬钩提竿收鱼，鱼种图鉴与钓具升级；玩家周围 5 米实时高性能画面（高细节地形水面、满配雪花、动态阴影），5 米外自动降级省性能，帧率看门狗实时调档。',
  controlsHint: '摇杆/WASD 撑船 · 靠近钓点长按抛竿 · 咬钩时点提竿 · 拖拽转视角',
  notes:
    '十倍江湖钓鱼游戏：程序化蜿蜒大河地形（远景低模 + 玩家身边高细节补丁）、双层水面着色（近景圆盘折射/泡沫/涟漪，远景便宜着色）、GPU 雪花跟随玩家 5 米分级、帧率看门狗三档动态调级、钓鱼状态机（找钓点→抛竿→咬钩→提竿→图鉴/升级/结算）。',
};
