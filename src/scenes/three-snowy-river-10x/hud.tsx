import { commandRef, hudStore, inputState, type HudSnapshot } from './hudStore';
import { SPECIES, UPGRADE_INFO, upgradeCost, MAX_UPGRADE_LV } from './gameState';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

function useHud(): HudSnapshot {
  return useSyncExternalStore(hudStore.subscribe, hudStore.get, hudStore.get);
}

const RARITY_STARS = ['', '★', '★★', '★★★', '★★★★'];

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** 虚拟摇杆（触屏） */
function Joystick() {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);

  const setKnob = (dx: number, dy: number) => {
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const onDown = (e: React.PointerEvent) => {
    if (activeId.current !== null) return;
    activeId.current = e.pointerId;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerId !== activeId.current || !baseRef.current) return;
    const rect = baseRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const maxR = rect.width / 2;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    setKnob(dx, dy);
    inputState.moveX = dx / maxR;
    inputState.moveY = dy / maxR;
  };
  const onUp = (e: React.PointerEvent) => {
    if (e.pointerId !== activeId.current) return;
    activeId.current = null;
    setKnob(0, 0);
    inputState.moveX = 0;
    inputState.moveY = 0;
  };

  return (
    <div
      ref={baseRef}
      className="pointer-events-auto relative h-28 w-28 touch-none rounded-full border border-white/20 bg-white/5 backdrop-blur-sm"
      style={{ WebkitTapHighlightColor: 'transparent' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <div
        ref={knobRef}
        className="absolute top-1/2 left-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30 bg-white/25"
        style={{ marginLeft: 0, marginTop: 0 }}
      />
    </div>
  );
}

/** 主行动按钮（抛竿/提竿/收竿） */
function ActionButton() {
  const hud = useHud();
  const cmd = commandRef.current;
  const [charge, setCharge] = useState(0);

  useEffect(() => {
    if (hud.phase !== 'charging') {
      setCharge(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      setCharge(hudStore.get().phase === 'charging' ? Math.min(1, charge + 0.05) : 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.phase]);

  if (hud.screen !== 'playing') return null;

  if (hud.phase === 'bite') {
    return (
      <button
        className="pointer-events-auto h-20 w-20 rounded-full border-2 border-amber-300/80 bg-amber-500/85 text-lg font-bold text-amber-950 shadow-[0_0_28px_rgba(255,190,80,0.55)] active:scale-95"
        style={{ animation: 'pulse 0.5s infinite' }}
        onPointerDown={() => cmd?.hook()}
      >
        提竿
      </button>
    );
  }
  if (hud.phase === 'charging') {
    return (
      <button
        className="pointer-events-auto relative h-20 w-20 overflow-hidden rounded-full border border-white/40 bg-white/15 text-base font-medium text-white"
        onPointerUp={() => cmd?.releaseCast()}
        onPointerLeave={() => cmd?.releaseCast()}
      >
        <div
          className="absolute inset-x-0 bottom-0 bg-amber-400/60"
          style={{ height: `${Math.round(charge * 100)}%` }}
        />
        <span className="relative">松手</span>
      </button>
    );
  }
  if (hud.phase === 'waiting') {
    return (
      <button
        className="pointer-events-auto h-16 w-16 rounded-full border border-white/30 bg-white/12 text-sm text-white/90 backdrop-blur-sm active:scale-95"
        onPointerDown={() => cmd?.reelIn()}
      >
        收竿
      </button>
    );
  }
  if (hud.phase === 'reeling') {
    return (
      <div className="pointer-events-none h-16 w-16 rounded-full border border-white/20 bg-white/8 text-center text-xs leading-16 text-white/70">
        收鱼中
      </div>
    );
  }
  // row
  if (hud.nearHotspot) {
    return (
      <button
        className="pointer-events-auto h-20 w-20 rounded-full border-2 border-sky-300/70 bg-sky-500/70 text-lg font-bold text-white shadow-[0_0_24px_rgba(90,190,255,0.45)] active:scale-95"
        onPointerDown={() => cmd?.pressCast()}
        onPointerUp={() => cmd?.releaseCast()}
      >
        抛竿
      </button>
    );
  }
  return null;
}

/** 图鉴面板 */
function CollectionPanel() {
  const hud = useHud();
  if (!hud.showCollection) return null;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-sm">
      <div className="max-h-[76dvh] w-[88vw] max-w-md overflow-y-auto rounded-2xl border border-white/12 bg-[#101a24]/95 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">鱼种图鉴</h3>
          <button
            className="rounded-lg border border-white/15 px-3 py-1 text-xs text-white/70"
            onClick={() => hudStore.set({ showCollection: false })}
          >
            关闭
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          {SPECIES.map((sp) => {
            const count = hud.collection[sp.id] ?? 0;
            return (
              <div
                key={sp.id}
                className="flex items-center justify-between rounded-xl border border-white/8 bg-white/4 px-3 py-2"
              >
                <div>
                  <span className="text-sm text-white">{count > 0 ? sp.name : '？？？？'}</span>
                  <span className="ml-2 text-[10px] text-amber-300/80">{RARITY_STARS[sp.rarity]}</span>
                </div>
                <div className="text-xs text-white/50">
                  {count > 0 ? `已钓 ${count} 条 · ${sp.score}分` : `钓点等级${['普通', '肥沃', '秘境'][sp.minTier]}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 升级面板 */
function UpgradePanel() {
  const hud = useHud();
  if (!hud.showUpgrades) return null;
  const kinds = ['rod', 'line', 'bait'] as const;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-sm">
      <div className="w-[88vw] max-w-md rounded-2xl border border-white/12 bg-[#101a24]/95 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">钓具铺 · 铜钱 {hud.coins}</h3>
          <button
            className="rounded-lg border border-white/15 px-3 py-1 text-xs text-white/70"
            onClick={() => hudStore.set({ showUpgrades: false })}
          >
            关闭
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          {kinds.map((k) => {
            const lv = hud.upgrades[k];
            const maxed = lv >= MAX_UPGRADE_LV;
            const cost = upgradeCost(k, lv);
            const afford = hud.coins >= cost;
            return (
              <div key={k} className="rounded-xl border border-white/8 bg-white/4 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm text-white">
                      {UPGRADE_INFO[k].name} · Lv{lv}
                    </span>
                    <p className="mt-0.5 text-[11px] text-white/45">{UPGRADE_INFO[k].desc}</p>
                  </div>
                  <button
                    disabled={maxed || !afford}
                    className={`rounded-lg px-3 py-1.5 text-xs ${
                      maxed
                        ? 'border border-white/10 text-white/35'
                        : afford
                          ? 'bg-amber-500/85 font-medium text-amber-950 active:scale-95'
                          : 'border border-white/10 text-white/35'
                    }`}
                    onClick={() => commandRef.current?.buyUpgrade(k)}
                  >
                    {maxed ? '已满级' : `${cost} 文`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 开场引导 */
function IntroOverlay() {
  const hud = useHud();
  if (hud.screen !== 'intro') return null;
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-end justify-center bg-gradient-to-b from-black/30 via-black/45 to-black/75 px-6 pb-10">
      <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#101a24]/92 p-6 text-center">
        <h1 className="text-2xl font-bold tracking-wide text-white">雪江独钓 · 十倍江湖</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          撑船驶向涟漪钓点，长按抛竿、咬钩瞬间提竿。
          <br />
          三分钟一「日」，钓出你的图鉴，赚铜钱升级钓具。
        </p>
        <div className="mt-3 text-[11px] leading-relaxed text-white/45">
          触屏：左下摇杆撑船 · 右下按钮抛竿/提竿 · 拖画面转视角
          <br />
          电脑：WASD 撑船 · 空格抛竿/提竿 · R 收竿
        </div>
        <button
          className="mt-5 w-full rounded-xl bg-sky-500/85 py-3 text-base font-semibold text-white active:scale-[0.98]"
          onClick={() => commandRef.current?.startDay()}
        >
          开钓
        </button>
      </div>
    </div>
  );
}

/** 结算 */
function SettlementOverlay() {
  const hud = useHud();
  if (hud.screen !== 'settlement') return null;
  const counts = new Map<string, number>();
  for (const c of hud.dayCatches) counts.set(c.speciesId, (counts.get(c.speciesId) ?? 0) + 1);
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-[88vw] max-w-md rounded-2xl border border-white/12 bg-[#101a24]/95 p-6">
        <h2 className="text-center text-xl font-bold text-white">第 {hud.day} 日 收竿</h2>
        <div className="mt-4 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl border border-white/8 bg-white/4 py-3">
            <div className="text-lg font-bold text-amber-300">{hud.score}</div>
            <div className="text-[11px] text-white/45">本日得分</div>
          </div>
          <div className="rounded-xl border border-white/8 bg-white/4 py-3">
            <div className="text-lg font-bold text-sky-300">{hud.bestScore}</div>
            <div className="text-[11px] text-white/45">最好成绩</div>
          </div>
        </div>
        <div className="mt-3 max-h-40 overflow-y-auto rounded-xl border border-white/8 bg-white/4 p-3">
          {counts.size === 0 ? (
            <p className="text-center text-xs text-white/40">今天空军了，明天再战。</p>
          ) : (
            [...counts.entries()].map(([id, n]) => {
              const sp = SPECIES.find((s) => s.id === id);
              return (
                <div key={id} className="flex justify-between py-0.5 text-sm text-white/80">
                  <span>{sp?.name ?? id}</span>
                  <span>×{n}</span>
                </div>
              );
            })
          )}
        </div>
        <button
          className="mt-4 w-full rounded-xl bg-sky-500/85 py-3 text-base font-semibold text-white active:scale-[0.98]"
          onClick={() => commandRef.current?.nextDay()}
        >
          再来一天
        </button>
      </div>
    </div>
  );
}

/** 顶部状态条 */
function TopBar() {
  const hud = useHud();
  if (hud.screen === 'intro') return null;
  return (
    <div className="pointer-events-none absolute top-0 right-0 left-0 z-20 flex items-start justify-between p-3">
      <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2 backdrop-blur-sm">
        <div className="flex items-center gap-2 text-xs text-white/85">
          <span>第 {hud.day} 日</span>
          <span className="font-mono">{fmtTime(hud.timeLeft)}</span>
        </div>
        <div className="mt-1 h-1 w-36 overflow-hidden rounded-full bg-white/12">
          <div
            className="h-full rounded-full bg-sky-400/80 transition-[width] duration-200"
            style={{ width: `${Math.round((hud.timeLeft / 180) * 100)}%` }}
          />
        </div>
        <div className="mt-1 flex gap-3 text-[11px] text-white/60">
          <span>得分 {hud.score}</span>
          <span>铜钱 {hud.coins}</span>
        </div>
      </div>
      <div className="pointer-events-auto flex gap-1.5">
        <button
          className="rounded-lg border border-white/12 bg-black/35 px-2.5 py-1.5 text-[11px] text-white/80 backdrop-blur-sm active:scale-95"
          onClick={() => hudStore.set({ showCollection: true })}
        >
          图鉴
        </button>
        <button
          className="rounded-lg border border-white/12 bg-black/35 px-2.5 py-1.5 text-[11px] text-white/80 backdrop-blur-sm active:scale-95"
          onClick={() => hudStore.set({ showUpgrades: true })}
        >
          钓具
        </button>
        <button
          className="rounded-lg border border-white/12 bg-black/35 px-2.5 py-1.5 text-[11px] text-white/80 backdrop-blur-sm active:scale-95"
          onClick={() => commandRef.current?.toggleMute()}
        >
          {hud.muted ? '🔇' : '🔊'}
        </button>
      </div>
    </div>
  );
}

function PerfBadge() {
  const hud = useHud();
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(new URL(window.location.href).searchParams.has('perf'));
  }, []);
  if (!show || !hud.perf || hud.screen === 'intro') return null;
  return (
    <div className="pointer-events-none absolute bottom-24 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-white/12 bg-black/55 px-3 py-1.5 font-mono text-[10px] text-emerald-300 backdrop-blur-sm">
      {hud.perf.fps.toFixed(0)} fps · {hud.perf.tier} · 雪{hud.perf.snow}
      {hud.perf.locked ? ' ·锁定' : ' ·自动'}
    </div>
  );
}

function Toast() {
  const hud = useHud();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!hud.toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2400);
    return () => clearTimeout(t);
  }, [hud.toast]);
  if (!visible || !hud.toast) return null;
  return (
    <div className="pointer-events-none absolute top-20 left-1/2 z-20 -translate-x-1/2 rounded-full border border-amber-300/30 bg-black/60 px-4 py-1.5 text-sm text-amber-200 backdrop-blur-sm">
      {hud.toast}
    </div>
  );
}

export function GameHud() {
  const hud = useHud();
  const [touch] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches,
  );

  useEffect(() => {
    if (hud.screen === 'playing' && hud.phase === 'row' && !hud.nearHotspot) {
      // 无常驻提示：仅在可抛竿时显示按钮
    }
  }, [hud.screen, hud.phase, hud.nearHotspot]);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      <TopBar />
      <Toast />
      <PerfBadge />
      {touch && hud.screen === 'playing' && (
        <div className="absolute bottom-6 left-5">
          <Joystick />
        </div>
      )}
      {!touch && hud.screen === 'playing' && (
        <div className="absolute bottom-5 left-5 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-[11px] text-white/50 backdrop-blur-sm">
          WASD 撑船 · 空格抛竿/提竿 · R 收竿
        </div>
      )}
      <div className="absolute bottom-6 right-5 flex flex-col items-center gap-2">
        <ActionButton />
      </div>
      <CollectionPanel />
      <UpgradePanel />
      <IntroOverlay />
      <SettlementOverlay />
    </div>
  );
}
