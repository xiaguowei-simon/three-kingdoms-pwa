import React, { useEffect, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { HomePage } from '@/pages/Home/HomePage';
import { GameSetupPage } from '@/pages/GameSetup/GameSetupPage';
import { GameBoardPage } from '@/pages/GameBoard/GameBoardPage';
import { MultiplayerPage } from '@/pages/Multiplayer/MultiplayerPage';
import { HeroGalleryPage } from '@/pages/HeroGallery/HeroGalleryPage';
import { CardGalleryPage } from '@/pages/CardGallery/CardGalleryPage';
import { TutorialPage } from '@/pages/Tutorial/TutorialPage';
import { StatisticsPage } from '@/pages/Statistics/StatisticsPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { RefreshCw } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const { route } = useGameStore();
  const [deferredInstall, setDeferredInstall] = useState<BeforeInstallPromptEvent | null>(null);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstall(e as BeforeInstallPromptEvent);
    };
    const onSwUpdate = () => setUpdateReady(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('tk-sw-update', onSwUpdate);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('tk-sw-update', onSwUpdate);
    };
  }, []);

  const handleInstallPWA = async () => {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    await deferredInstall.userChoice;
    setDeferredInstall(null);
  };

  const handleReloadForUpdate = () => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
        window.location.reload();
      });
    } else {
      window.location.reload();
    }
  };

  return (
    <>
      {updateReady && (
        <div
          className="glass-bar"
          style={{
            position: 'fixed',
            top: 'calc(54px + env(safe-area-inset-top, 0px))',
            right: 12,
            zIndex: 80,
            padding: '8px 12px',
            borderRadius: 12,
            border: '1px solid var(--accent-bronze)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
          }}
        >
          <span>发现新版本缓存</span>
          <button
            type="button"
            className="btn-bronze pressable"
            style={{ minHeight: 30, padding: '3px 9px', fontSize: 12 }}
            onClick={handleReloadForUpdate}
          >
            <RefreshCw size={12} />
            立即更新
          </button>
          <button
            type="button"
            className="btn-ghost"
            style={{ minHeight: 28, padding: '2px 6px', fontSize: 12 }}
            onClick={() => setUpdateReady(false)}
            aria-label="关闭更新提示"
          >
            ×
          </button>
        </div>
      )}

      {route === 'home' && (
        <HomePage canInstallPWA={Boolean(deferredInstall)} onInstallPWA={handleInstallPWA} />
      )}
      {route === 'setup' && <GameSetupPage />}
      {route === 'board' && <GameBoardPage />}
      {route === 'multiplayer' && <MultiplayerPage />}
      {route === 'heroes' && <HeroGalleryPage />}
      {route === 'cards' && <CardGalleryPage />}
      {route === 'tutorial' && <TutorialPage />}
      {route === 'stats' && <StatisticsPage />}
      {route === 'settings' && <SettingsPage />}
    </>
  );
};
