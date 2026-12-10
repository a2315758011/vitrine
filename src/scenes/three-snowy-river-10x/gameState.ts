/**
 * 钓鱼玩法纯逻辑（不依赖 Three.js / DOM，计时用可注入时钟，便于无头验证）。
 */

export type Phase = 'row' | 'charging' | 'waiting' | 'bite' | 'reeling' | 'settlement';

export interface FishSpecies {
  id: string;
  name: string;
  rarity: 1 | 2 | 3 | 4; // 星级
  weight: number; // 出现权重
  coins: number;
  score: number;
  minTier: 0 | 1 | 2; // 出现所需钓点等级
}

export const SPECIES: readonly FishSpecies[] = [
  { id: 'baitiao', name: '白条', rarity: 1, weight: 34, coins: 4, score: 10, minTier: 0 },
  { id: 'jiyu', name: '鲫鱼', rarity: 1, weight: 30, coins: 5, score: 14, minTier: 0 },
  { id: 'liyu', name: '鲤鱼', rarity: 2, weight: 18, coins: 10, score: 30, minTier: 0 },
  { id: 'caoyu', name: '草鱼', rarity: 2, weight: 12, coins: 12, score: 36, minTier: 1 },
  { id: 'guiyu', name: '鳜鱼', rarity: 3, weight: 7, coins: 24, score: 80, minTier: 1 },
  { id: 'wuchang', name: '武昌鱼', rarity: 3, weight: 5, coins: 28, score: 95, minTier: 2 },
  { id: 'jinli', name: '锦鲤', rarity: 4, weight: 2.4, coins: 60, score: 220, minTier: 2 },
];

export interface UpgradeLevels {
  rod: number; // 鱼竿：咬钩窗口 +0.18s/级
  line: number; // 鱼线：稀有鱼概率 +9%/级
  bait: number; // 鱼饵：等待时间 -11%/级
}

export const UPGRADE_INFO: Record<keyof UpgradeLevels, { name: string; desc: string; baseCost: number }> = {
  rod: { name: '鱼竿', desc: '提竿窗口 +0.18s/级', baseCost: 30 },
  line: { name: '鱼线', desc: '稀有鱼概率 +9%/级', baseCost: 45 },
  bait: { name: '鱼饵', desc: '咬钩等待 -11%/级', baseCost: 38 },
};

export const upgradeCost = (kind: keyof UpgradeLevels, lv: number): number =>
  Math.round(UPGRADE_INFO[kind].baseCost * Math.pow(1.85, lv));

export const MAX_UPGRADE_LV = 5;

export const DAY_SECONDS = 180;
export const BITE_WINDOW_BASE = 0.95;
export const BITE_WINDOW_PER_ROD_LV = 0.18;
export const WAIT_BASE = 4.2;
export const WAIT_PER_BAIT_LV = 0.11;

export interface Hotspot {
  id: number;
  x: number;
  z: number;
  tier: 0 | 1 | 2; // 普通钓点 / 肥沃渔场 / 秘境深潭
  fishLeft: number;
}

export interface CatchRecord {
  speciesId: string;
  day: number;
}

export interface GameState {
  phase: Phase;
  day: number;
  timeLeft: number;
  score: number;
  coins: number;
  bestScore: number;
  upgrades: UpgradeLevels;
  collection: Record<string, number>;
  dayCatches: CatchRecord[];
  hotspot: Hotspot | null;
  castCharge: number; // 蓄力 0..1
  biteTimer: number; // 等待咬钩倒计时
  biteWindow: number; // 咬钩窗口剩余
  reelTimer: number;
}

export interface GameDeps {
  now: () => number;
  save: (s: PersistState) => void;
}

export interface PersistState {
  bestScore: number;
  collection: Record<string, number>;
  coins: number;
  upgrades: UpgradeLevels;
}

const HOTSPOT_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;

/** 钓点候选位置（沿河分布，避开出生点） */
export const HOTSPOT_SPOTS: readonly { x: number; z: number; tier: 0 | 1 | 2 }[] = [
  { x: 8, z: 0.5, tier: 0 },
  { x: -14, z: -4.2, tier: 0 },
  { x: 24, z: 9.8, tier: 1 },
  { x: -30, z: 6.4, tier: 1 },
  { x: 42, z: -6.2, tier: 1 },
  { x: -46, z: -8.5, tier: 2 },
  { x: 55, z: 4.8, tier: 2 },
];

export function createInitialState(persist: PersistState): GameState {
  return {
    phase: 'row',
    day: 1,
    timeLeft: DAY_SECONDS,
    score: 0,
    coins: persist.coins,
    bestScore: persist.bestScore,
    upgrades: { ...persist.upgrades },
    collection: { ...persist.collection },
    dayCatches: [],
    hotspot: null,
    castCharge: 0,
    biteTimer: 0,
    biteWindow: 0,
    reelTimer: 0,
  };
}

export function loadPersist(): PersistState {
  const fallback: PersistState = {
    bestScore: 0,
    collection: {},
    coins: 0,
    upgrades: { rod: 0, line: 0, bait: 0 },
  };
  try {
    const raw = localStorage.getItem('snowy-river-10x-save');
    if (!raw) return fallback;
    const data = JSON.parse(raw) as Partial<PersistState>;
    return {
      bestScore: typeof data.bestScore === 'number' ? data.bestScore : 0,
      collection: data.collection ?? {},
      coins: typeof data.coins === 'number' ? data.coins : 0,
      upgrades: { ...fallback.upgrades, ...(data.upgrades ?? {}) },
    };
  } catch {
    return fallback;
  }
}

export function savePersist(s: PersistState): void {
  try {
    localStorage.setItem('snowy-river-10x-save', JSON.stringify(s));
  } catch {
    /* 隐私模式下静默失败 */
  }
}

/** 按钓点等级与鱼线等级抽取鱼种 */
export function rollSpecies(hotspotTier: 0 | 1 | 2, lineLv: number, rng: () => number = Math.random): FishSpecies {
  const luck = 1 + lineLv * 0.09;
  const pool = SPECIES.filter((s) => s.minTier <= hotspotTier);
  const weights = pool.map((s) => {
    const rarityBoost = s.rarity >= 3 ? luck : s.rarity === 2 ? 1 + (luck - 1) * 0.5 : 1;
    return s.weight * rarityBoost;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return pool[i]!;
  }
  return pool[0]!;
}

export function biteWaitSeconds(baitLv: number, rng: () => number = Math.random): number {
  const base = WAIT_BASE * Math.pow(1 - WAIT_PER_BAIT_LV, baitLv);
  return base * (0.55 + rng() * 0.9);
}

export function biteWindowSeconds(rodLv: number): number {
  return BITE_WINDOW_BASE + rodLv * BITE_WINDOW_PER_ROD_LV;
}

/** 每帧推进状态机；返回需要表现层播放的事件 */
export interface FrameEvents {
  bite?: boolean;
  caught?: FishSpecies;
  missed?: boolean;
  dayEnd?: boolean;
  hotspotDepleted?: Hotspot;
}

export function tickState(
  s: GameState,
  dt: number,
  rng: () => number = Math.random,
): FrameEvents {
  const ev: FrameEvents = {};
  if (s.phase === 'row' || s.phase === 'charging') {
    s.timeLeft -= dt;
    if (s.timeLeft <= 0) {
      s.timeLeft = 0;
      s.phase = 'settlement';
      ev.dayEnd = true;
    }
    return ev;
  }
  if (s.phase === 'waiting') {
    s.timeLeft -= dt;
    s.biteTimer -= dt;
    if (s.timeLeft <= 0) {
      s.timeLeft = 0;
      s.phase = 'settlement';
      ev.dayEnd = true;
      return ev;
    }
    if (s.biteTimer <= 0) {
      s.phase = 'bite';
      s.biteWindow = biteWindowSeconds(s.upgrades.rod);
      ev.bite = true;
    }
    return ev;
  }
  if (s.phase === 'bite') {
    s.timeLeft -= dt;
    s.biteWindow -= dt;
    if (s.timeLeft <= 0) {
      s.timeLeft = 0;
      s.phase = 'settlement';
      ev.dayEnd = true;
      return ev;
    }
    if (s.biteWindow <= 0) {
      // 错过咬钩，鱼跑了
      s.phase = 'waiting';
      s.biteTimer = biteWaitSeconds(s.upgrades.bait, rng) * 0.7;
      ev.missed = true;
    }
    return ev;
  }
  if (s.phase === 'reeling') {
    s.timeLeft -= dt;
    s.reelTimer -= dt;
    if (s.timeLeft <= 0) {
      s.timeLeft = 0;
      s.phase = 'settlement';
      ev.dayEnd = true;
      return ev;
    }
    if (s.reelTimer <= 0) {
      const species = rollSpecies(s.hotspot?.tier ?? 0, s.upgrades.line, rng);
      s.score += species.score;
      s.coins += species.coins;
      s.collection[species.id] = (s.collection[species.id] ?? 0) + 1;
      s.dayCatches.push({ speciesId: species.id, day: s.day });
      if (s.hotspot) {
        s.hotspot.fishLeft -= 1;
        if (s.hotspot.fishLeft <= 0) {
          ev.hotspotDepleted = s.hotspot;
          s.hotspot = null;
        }
      }
      s.phase = 'row';
      ev.caught = species;
      if (s.score > s.bestScore) s.bestScore = s.score;
    }
    return ev;
  }
  return ev;
}

/** 开始蓄力抛竿 */
export function startCharge(s: GameState): boolean {
  if (s.phase !== 'row' || !s.hotspot) return false;
  s.phase = 'charging';
  s.castCharge = 0;
  return true;
}

/** 松手完成抛竿（charge 0..1），进入等待 */
export function releaseCast(s: GameState, charge: number, rng: () => number = Math.random): boolean {
  if (s.phase !== 'charging') return false;
  s.castCharge = charge;
  s.phase = 'waiting';
  s.biteTimer = biteWaitSeconds(s.upgrades.bait, rng);
  return true;
}

/** 咬钩窗口内提竿 */
export function hookSet(s: GameState): boolean {
  if (s.phase !== 'bite') return false;
  s.phase = 'reeling';
  s.reelTimer = 0.9;
  return true;
}

/** 主动收竿回到划船 */
export function reelIn(s: GameState): boolean {
  if (s.phase !== 'waiting' && s.phase !== 'bite') return false;
  s.phase = 'row';
  return true;
}

/** 结算并开启新的一天 */
export function nextDay(s: GameState): void {
  s.day += 1;
  s.timeLeft = DAY_SECONDS;
  s.score = 0;
  s.dayCatches = [];
  s.phase = 'row';
  s.hotspot = null;
}

export const HOTSPOT_KEY_LIST = HOTSPOT_KEYS;
