import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import VaultScreen from './components/VaultScreen';
import Dashboard from './components/Dashboard';
import PrivacyOverlay from './components/PrivacyOverlay';
import { UpdateInfo } from './shared/types';

const BACKGROUND_GRACE_PERIOD_MS = 60000;

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [lockNotice, setLockNotice] = useState('');
  const [isPrivacyCoverVisible, setIsPrivacyCoverVisible] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const backgroundTimeRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    invoke<UpdateInfo | null>('check_for_update')
      .then((info) => {
        if (active && info) setAvailableUpdate(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleInstallUpdate = async () => {
    setIsInstallingUpdate(true);
    setUpdateError('');
    try {
      await invoke<boolean>('install_update');
    } catch (e) {
      setUpdateError(String(e));
      setIsInstallingUpdate(false);
    }
  };

  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'hidden') {
        setIsPrivacyCoverVisible(true);
        backgroundTimeRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const bgTime = backgroundTimeRef.current;
        backgroundTimeRef.current = null;
        
        if (isUnlocked && bgTime && Date.now() - bgTime >= BACKGROUND_GRACE_PERIOD_MS) {
          try {
            await invoke('lock_vault');
          } catch (e) {
            console.error('Failed to lock on background timeout:', e);
          }
          setLockNotice('');
          setIsUnlocked(false);
        }
        setIsPrivacyCoverVisible(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isUnlocked]);

  return (
    <div className="w-screen h-[100dvh] bg-[#080a0e] relative flex items-center justify-center overflow-hidden font-sans">
      <PrivacyOverlay isVisible={isPrivacyCoverVisible} />

      {!isUnlocked && (
        <>
          <div className="absolute top-[-24%] left-1/2 -translate-x-1/2 w-[72%] h-[58%] bg-emerald-500/12 rounded-full blur-[130px] pointer-events-none" />
          <div className="absolute bottom-[-28%] right-[-10%] w-[52%] h-[52%] bg-slate-500/10 rounded-full blur-[140px] pointer-events-none" />
          <div className="absolute inset-0 bg-noise z-0" />
        </>
      )}

      <main
        className={
          isUnlocked
            ? 'relative z-10 w-full h-[100dvh] bg-[#080a0e] flex flex-col overflow-hidden'
            : 'relative z-10 w-full md:max-w-5xl h-[100dvh] md:h-[calc(100dvh-3rem)] md:rounded-[2rem] bg-[#0c0f15]/60 backdrop-blur-3xl md:border md:border-white/[0.06] shadow-[0_24px_80px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]'
        }
      >
        {isUnlocked ? (
          <Dashboard
            onLock={(notice?: string) => {
              setLockNotice(notice ?? '');
              setIsUnlocked(false);
            }}
          />
        ) : (
          <VaultScreen
            initialNotice={lockNotice}
            onUnlocked={() => {
              setLockNotice('');
              setIsUnlocked(true);
            }}
          />
        )}
      </main>

      {!isUnlocked && availableUpdate && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-full bg-zinc-900/95 border border-white/10 shadow-2xl text-xs text-zinc-200 max-w-[calc(100vw-2rem)]"
        >
          <span className="truncate">
            Có bản mới <strong>v{availableUpdate.version}</strong>
            {updateError ? ` — ${updateError}` : ''}
          </span>
          <button
            type="button"
            onClick={handleInstallUpdate}
            disabled={isInstallingUpdate}
            className="px-3 py-1 rounded-full bg-white text-black font-medium hover:bg-zinc-200 disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {isInstallingUpdate ? 'Đang tải...' : 'Cập nhật'}
          </button>
          <button
            type="button"
            onClick={() => setAvailableUpdate(null)}
            disabled={isInstallingUpdate}
            aria-label="Đóng thông báo cập nhật"
            className="text-zinc-400 hover:text-white disabled:opacity-50 shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
