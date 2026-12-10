import { useSceneInspector } from '@engine/core/inspector';
import { PERF } from './quality';
import { useSceneRuntime } from '@engine/core/scene-context';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { Button } from '@ui-sdk/react/button';
import { useCallback, useEffect, useRef } from 'react';
import {
  CAMERA_SHOTS,
  createLeopardBattlefieldScene,
  DEFAULT_LEOPARD_PARAMS,
  type LeopardBattlefieldHandle,
  type LeopardBattlefieldParams,
} from './scene';

function CameraShotsSection({ onSelectShot }: { onSelectShot: (shotId: number) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      {CAMERA_SHOTS.map((shot) => (
        <Button
          key={shot.id}
          onClick={() => onSelectShot(shot.id)}
          className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
        >
          <span className="truncate">{shot.label}</span>
          <span className="font-mono text-[9.5px] text-[#6d7687]">{shot.id}</span>
        </Button>
      ))}
    </div>
  );
}

function CombatActionsSection({
  onFireMainGun,
  onTriggerAp,
  onTriggerBurst,
  onTriggerArtillery,
  onToggleBulletTime,
}: {
  onFireMainGun: () => void;
  onTriggerAp: () => void;
  onTriggerBurst: () => void;
  onTriggerArtillery: () => void;
  onToggleBulletTime: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      <Button
        onClick={onFireMainGun}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:border-amber-400/45 hover:bg-amber-500/20"
      >
        <span className="truncate">Fire 120mm L/55</span>
        <span className="font-mono text-[9.5px] text-amber-300/70">E</span>
      </Button>
      <Button
        onClick={onTriggerArtillery}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-red-400/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-200 transition-colors hover:border-red-400/45 hover:bg-red-500/20"
      >
        <span className="truncate">Artillery Blast</span>
        <span className="font-mono text-[9.5px] text-red-300/70">B</span>
      </Button>
      <Button
        onClick={onTriggerAp}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-orange-400/25 bg-orange-500/10 px-2.5 py-1.5 text-[11px] font-medium text-orange-200 transition-colors hover:border-orange-400/45 hover:bg-orange-500/20"
      >
        <span className="truncate">Heavy AP Bounce</span>
        <span className="font-mono text-[9.5px] text-orange-300/70">Q</span>
      </Button>
      <Button
        onClick={onTriggerBurst}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
      >
        <span className="truncate">Tracer Salvo</span>
        <span className="font-mono text-[9.5px] text-[#6d7687]">×5</span>
      </Button>
      <Button
        onClick={onToggleBulletTime}
        className="col-span-2 flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
      >
        <span className="truncate">Bullet-Time Freeze</span>
        <span className="font-mono text-[9.5px] text-[#6d7687]">SPACE</span>
      </Button>
    </div>
  );
}

export default function ThreeLeopardBattlefieldPage() {
  const { viewportControls } = useSceneRuntime();
  const handleRef = useRef<LeopardBattlefieldHandle | null>(null);

  const params = useSceneInspector<LeopardBattlefieldParams>({
    title: 'Leopard 2A7V',
    defaults: DEFAULT_LEOPARD_PARAMS,
    presets: [
      {
        id: 'night-firefight',
        label: 'Night Firefight',
        values: {
          combatTempo: 1.0,
          fireIntensity: 1.15,
          moonlight: 1.05,
          bloomStrength: 0.44,
          autoCombat: true,
        },
      },
      {
        id: 'heavy-barrage',
        label: 'Heavy Barrage',
        values: {
          combatTempo: 1.75,
          fireIntensity: 1.45,
          moonlight: 0.9,
          bloomStrength: 0.56,
          autoCombat: true,
        },
      },
      {
        id: 'moonlit-recon',
        label: 'Moonlit Recon',
        values: {
          combatTempo: 0.55,
          fireIntensity: 0.85,
          moonlight: 1.4,
          bloomStrength: 0.34,
          autoCombat: true,
        },
      },
    ],
    sections: [
      {
        id: 'combat',
        title: 'Battlefield Simulation',
        controls: [
          {
            type: 'slider',
            key: 'combatTempo',
            label: 'Engagement tempo',
            min: 0.25,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'toggle',
            key: 'autoCombat',
            label: 'Autonomous firing & ricochets',
          },
          {
            type: 'toggle',
            key: 'autoOrbit',
            label: 'Isometric turntable',
          },
        ],
      },
      {
        id: 'lighting',
        title: 'Chiaroscuro Lighting',
        controls: [
          {
            type: 'slider',
            key: 'fireIntensity',
            label: 'Barrel & ruin fire',
            min: 0.2,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'slider',
            key: 'moonlight',
            label: 'Steel moonlight',
            min: 0.3,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'slider',
            key: 'bloomStrength',
            label: 'HDR muzzle bloom',
            min: 0.0,
            max: 0.9,
            step: 0.02,
          },
        ],
      },
    ],
    extensions: [
      {
        id: 'combat-actions',
        title: 'Tactical Triggers',
        placement: 'section',
        defaultOpen: true,
        render: () => (
          <CombatActionsSection
            onFireMainGun={() => handleRef.current?.fireMainGun()}
            onTriggerAp={() => handleRef.current?.triggerApRicochet()}
            onTriggerBurst={() => handleRef.current?.triggerTracerBurst(5)}
            onTriggerArtillery={() => handleRef.current?.triggerArtilleryStrike()}
            onToggleBulletTime={() => handleRef.current?.toggleBulletTime()}
          />
        ),
      },
      {
        id: 'shots',
        title: 'Camera Shots',
        placement: 'section',
        defaultOpen: true,
        render: () => (
          <CameraShotsSection onSelectShot={(shotId) => handleRef.current?.setShot(shotId)} />
        ),
      },
    ],
  });

  useEffect(() => {
    return viewportControls.registerDirectorActions({
      setShot: (shotId: number) => handleRef.current?.setShot(shotId),
      setParticlesVisible: (visible: boolean) => handleRef.current?.setParticlesVisible(visible),
      fireMainGun: () => handleRef.current?.fireMainGun(),
      triggerApRicochet: () => handleRef.current?.triggerApRicochet(),
      triggerTracerBurst: (count?: number) => handleRef.current?.triggerTracerBurst(count),
      triggerArtilleryStrike: () => handleRef.current?.triggerArtilleryStrike(),
      toggleBulletTime: () => handleRef.current?.toggleBulletTime(),
    });
  }, [viewportControls]);

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      const handle = await createLeopardBattlefieldScene(ctx, params, viewportControls);
      handleRef.current = handle;
      return handle.controller;
    },
    [params, viewportControls],
  );

  return <ThreeWebGPUViewport setup={setup} cameraFov={26} maxDpr={PERF ? 1 : 2} antialias={!PERF} />;
}
