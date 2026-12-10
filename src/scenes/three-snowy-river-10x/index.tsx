import { useSceneRuntime } from '@engine/core/scene-context';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback, useEffect, useRef } from 'react';
import { detectLite } from './quality';
import { createSnowyRiver10xScene, DEFAULT_10X_PARAMS, type SnowyRiver10xHandle } from './scene';
import { GameHud } from './hud';

export default function ThreeSnowyRiver10xPage() {
  const { viewportControls } = useSceneRuntime();
  const handleRef = useRef<SnowyRiver10xHandle | null>(null);

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      const handle = await createSnowyRiver10xScene(ctx, DEFAULT_10X_PARAMS, viewportControls);
      handleRef.current = handle;
      return handle.controller;
    },
    [viewportControls],
  );

  useEffect(() => {
    return () => {
      handleRef.current = null;
    };
  }, []);

  const lite = detectLite();
  return (
    <>
      <ThreeWebGPUViewport setup={setup} cameraFov={42} maxDpr={lite ? 1.25 : 2} antialias={!lite} />
      <GameHud />
    </>
  );
}
