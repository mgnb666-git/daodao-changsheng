import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useSession, syncPageFromHash, type GamePage } from '../app/session';
import { PendingDecisionModal } from './components/PendingDecisionModal';
import { CombatModal } from './components/CombatModal';
import { Icon, Seal } from './components/common';
import { GameShell } from './components/GameShell';
import { CharacterPage } from './pages/CharacterPage';
import { CreateCharacterPage } from './pages/CreateCharacterPage';
import { CultivationPage } from './pages/CultivationPage';
import { EndingScreen } from './pages/EndingScreen';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { MapPage } from './pages/MapPage';
import { MorePage } from './pages/MorePage';
import { NpcPage } from './pages/NpcPage';
import { SavesPage } from './pages/SavesPage';
import { TitlePage } from './pages/TitlePage';
import { WorldLogPage } from './pages/WorldLogPage';

const SHORTCUT_PAGES: Record<string, GamePage> = {
  '1': 'home',
  '2': 'character',
  '3': 'cultivation',
  '4': 'inventory',
  '5': 'more',
  '6': 'map',
  '7': 'npcs',
  '8': 'worldlog',
};

export default function App() {
  const view = useSession((s) => s.view);
  const page = useSession((s) => s.page);
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const toast = useSession((s) => s.toast);
  const clearToast = useSession((s) => s.clearToast);

  useEffect(() => {
    void useSession.getState().init();
    const onHash = () => syncPageFromHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view, page]);

  // Resume an interrupted long action from its last saved checkpoint.
  useEffect(() => {
    if (view !== 'game' || !world || busy || world.ending || world.pendingDecision || !world.currentAction) return;
    const timer = window.setTimeout(() => {
      const state = useSession.getState();
      if (
        state.view === 'game' &&
        state.world?.currentAction &&
        !state.world.pendingDecision &&
        !state.world.ending &&
        !state.busy
      ) {
        void state.runCommand({ type: 'continueAction' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [view, world?.currentAction?.id, world?.currentAction?.elapsedDays, world?.pendingDecision, world?.ending, busy, world]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = SHORTCUT_PAGES[event.key];
      if (!target) return;
      const state = useSession.getState();
      if (state.view !== 'game' || !state.world || state.busy || state.world.pendingDecision || state.world.ending) return;
      event.preventDefault();
      state.navigate(target);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const goTitle = useSession((s) => s.goTitle);
  const goTitleFromStandalone = () => {
    void goTitle();
  };

  let content: ReactNode;
  if (view === 'booting') {
    content = <SplashScreen />;
  } else if (view === 'title') {
    content = <TitlePage />;
  } else if (view === 'creation') {
    content = <CreateCharacterPage />;
  } else if (!world) {
    if (page === 'saves') {
      content = (
        <StandaloneShell onBack={goTitleFromStandalone}>
          <SavesPage />
        </StandaloneShell>
      );
    } else {
      content = <TitlePage />;
    }
  } else if (world.ending && page !== 'saves') {
    content = <EndingScreen />;
  } else {
    const pages: Record<GamePage, ReactNode> = {
      home: <HomePage />,
      character: <CharacterPage />,
      cultivation: <CultivationPage />,
      inventory: <InventoryPage />,
      saves: <SavesPage />,
      help: <HelpPage />,
      more: <MorePage />,
      map: <MapPage />,
      npcs: <NpcPage />,
      worldlog: <WorldLogPage />,
    };
    content = (
      <GameShell page={page} world={world}>
        {pages[page]}
      </GameShell>
    );
  }

  return (
    <>
      {content}
      <div className="rotate-gate" role="status" aria-live="polite">
        <Seal>道</Seal>
        <p className="rotate-gate-title">请把手机竖过来</p>
        <p className="rotate-gate-text">这一版是一屏一视图，竖屏才看得全；横屏不提供上下滑动。</p>
      </div>
      {view === 'game' && world?.pendingDecision && <PendingDecisionModal world={world} />}
      {view === 'game' && world?.p2a?.activeCombat && <CombatModal />}
      {toast && (
        <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite" key={toast.id}>
          <Icon name={toast.tone === 'danger' ? 'warning' : toast.tone === 'success' ? 'check' : 'sparkle'} size={17} />
          <span className="toast-message">{toast.message}</span>
          <button type="button" className="toast-close" aria-label="关闭提示" onClick={clearToast}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
    </>
  );
}

function SplashScreen() {
  return (
    <div className="splash-screen" role="status" aria-live="polite">
      <div className="splash-mark">
        <Seal>道</Seal>
      </div>
      <p className="splash-title">大道长生</p>
      <p className="splash-sub">展卷中…</p>
    </div>
  );
}

function StandaloneShell({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return (
    <div className="app-shell standalone-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <Seal>长</Seal>
            <span className="brand-text">
              <span className="brand-title">大道长生</span>
              <span className="brand-sub">存档 · 本地命簿</span>
            </span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
            <Icon name="arrowLeft" size={16} />
            返回标题
          </button>
        </div>
      </header>
      <main className="standalone-main" id="main-content">
        {children}
      </main>
    </div>
  );
}
