/**
 * 轻量 HUD 状态桥：场景（Three.js）与 React HUD 之间的单向数据流 + 命令通道。
 */

export interface PerfInfo {
  fps: number;
  tier: 'high' | 'med' | 'low';
  snow: number;
  locked: boolean;
}

export interface HudSnapshot {
  screen: 'intro' | 'playing' | 'settlement';
  phase: 'row' | 'charging' | 'waiting' | 'bite' | 'reeling' | 'settlement';
  day: number;
  timeLeft: number;
  score: number;
  coins: number;
  bestScore: number;
  nearHotspot: boolean;
  hotspotTier: 0 | 1 | 2 | null;
  collection: Record<string, number>;
  dayCatches: { speciesId: string; day: number }[];
  upgrades: { rod: number; line: number; bait: number };
  muted: boolean;
  perf: PerfInfo | null;
  toast: string | null;
  showCollection: boolean;
  showUpgrades: boolean;
}

export interface InputState {
  moveX: number;
  moveY: number;
}

const initial: HudSnapshot = {
  screen: 'intro',
  phase: 'row',
  day: 1,
  timeLeft: 180,
  score: 0,
  coins: 0,
  bestScore: 0,
  nearHotspot: false,
  hotspotTier: null,
  collection: {},
  dayCatches: [],
  upgrades: { rod: 0, line: 0, bait: 0 },
  muted: false,
  perf: null,
  toast: null,
  showCollection: false,
  showUpgrades: false,
};

let snapshot: HudSnapshot = initial;
const listeners = new Set<() => void>();

export const hudStore = {
  get(): HudSnapshot {
    return snapshot;
  },
  set(partial: Partial<HudSnapshot>): void {
    snapshot = { ...snapshot, ...partial };
    for (const fn of listeners) fn();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** 场景每帧同步的输入（摇杆） */
export const inputState: InputState = { moveX: 0, moveY: 0 };

/** HUD → 场景命令通道（场景启动时注入实现） */
export interface GameCommands {
  pressCast(): void;
  releaseCast(): void;
  hook(): void;
  reelIn(): void;
  startDay(): void;
  nextDay(): void;
  buyUpgrade(kind: 'rod' | 'line' | 'bait'): void;
  toggleMute(): void;
  closePanels(): void;
}

export const commandRef: { current: GameCommands | null } = { current: null };
