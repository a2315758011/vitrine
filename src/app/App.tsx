import { ThemeProvider } from '@app/theme';
import { getSceneById } from '@app/scene-registry';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { GalleryPage } from '@/pages/GalleryPage';
import { SceneRoutePage } from '@/pages/SceneRoutePage';
import { SkillsPage } from '@/pages/SkillsPage';
import { SceneShell } from '@components/SceneShell';

const routerBasename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

// 独立游戏构建：设置 VITE_ENTRY_SCENE 后根路径直接进入指定场景（不进画廊）
const entrySceneId = (import.meta.env.VITE_ENTRY_SCENE as string | undefined)?.trim() || '';
const entryScene = entrySceneId ? getSceneById(entrySceneId) : undefined;

export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter basename={routerBasename}>
        <Routes>
          <Route
            path="/"
            element={entryScene ? <SceneShell key={entryScene.meta.id} scene={entryScene} /> : <GalleryPage />}
          />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/scenes/:sceneId" element={<SceneRoutePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
