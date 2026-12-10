/**
 * 动态性能分级：玩家周围 5 米高性能圈 + 全局档位看门狗。
 * HIGH  = 满配雪花 / 2048 阴影 / 高细节地形与水面补丁
 * MED   = 半量雪花 / 1024 阴影 / 保留补丁
 * LOW   = 少量雪花 / 无阴影 / 隐藏补丁与近景水面（远景着色器兜底）
 */

export type QualityTier = 'high' | 'med' | 'low';

export interface TierConfig {
  snowCount: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  nearPatch: boolean;
  nearWater: boolean;
  maxDpr: number;
}

export const TIER_CONFIG: Record<QualityTier, TierConfig> = {
  high: { snowCount: 16000, shadowMapSize: 2048, shadowsEnabled: true, nearPatch: true, nearWater: true, maxDpr: 2 },
  med: { snowCount: 8000, shadowMapSize: 1024, shadowsEnabled: true, nearPatch: true, nearWater: true, maxDpr: 1.5 },
  low: { snowCount: 2800, shadowMapSize: 512, shadowsEnabled: false, nearPatch: false, nearWater: false, maxDpr: 1 },
};

export function detectLite(): boolean {
  if (typeof window === 'undefined') return false;
  const url = new URL(window.location.href);
  if (url.searchParams.has('lite')) return url.searchParams.get('lite') !== '0';
  try {
    if (localStorage.getItem('vitrine-lite') === '1') return true;
  } catch {
    /* ignore */
  }
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.innerWidth, window.innerHeight) < 820;
  return touch && small;
}

export function resolveInitialTier(): { tier: QualityTier; locked: boolean } {
  if (typeof window === 'undefined') return { tier: 'med', locked: false };
  const url = new URL(window.location.href);
  const q = url.searchParams.get('q');
  if (q === 'high' || q === 'med' || q === 'low') return { tier: q, locked: true };
  return { tier: detectLite() ? 'med' : 'high', locked: false };
}

/**
 * 帧率看门狗：滚动统计平均帧率，连续过低自动降档，长期流畅且未锁档时回升。
 */
export class QualityWatchdog {
  private frames: number[] = [];
  private lowStreak = 0;
  private goodStreak = 0;
  tier: QualityTier;
  readonly locked: boolean;
  onTierChange: ((tier: QualityTier) => void) | null = null;

  constructor(initial: QualityTier, locked: boolean) {
    this.tier = initial;
    this.locked = locked;
  }

  /** 每帧调用，dt 单位秒 */
  frame(dt: number): void {
    if (dt <= 0 || dt > 1.5) return;
    this.frames.push(dt);
    if (this.frames.length > 90) this.frames.shift();
    if (this.frames.length < 45) return;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    const fps = 1 / avg;
    if (fps < 34) {
      this.lowStreak += 1;
      this.goodStreak = 0;
      if (this.lowStreak >= 3) {
        this.lowStreak = 0;
        this.downgrade();
      }
    } else if (fps > 52) {
      this.goodStreak += 1;
      this.lowStreak = 0;
      if (this.goodStreak >= 12) {
        this.goodStreak = 0;
        this.upgrade();
      }
    } else {
      this.lowStreak = 0;
      this.goodStreak = 0;
    }
  }

  private downgrade(): void {
    if (this.locked) return;
    if (this.tier === 'high') this.set('med');
    else if (this.tier === 'med') this.set('low');
  }

  private upgrade(): void {
    if (this.locked) return;
    if (this.tier === 'low') this.set('med');
    else if (this.tier === 'med') this.set('high');
  }

  set(tier: QualityTier): void {
    if (this.tier === tier) return;
    this.tier = tier;
    this.frames = [];
    this.onTierChange?.(tier);
  }

  currentFps(): number {
    if (this.frames.length < 10) return 0;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    return 1 / avg;
  }
}
