import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { Drawer } from '@base-ui/react/drawer';
import { tr } from '@clarity/shared';
import { App, StartupProblem } from './App';
import { SessionProvider } from './state/session';
import { ToastProvider } from './ui/Toast';
import 'sonner/dist/styles.css'; // Phase 57: before the app's own styles; the library's run-time copy is taken out at build (vite.config.ts)
import './styles/tokens.css';
import './styles/base.css';
import './styles/boardui.css'; // Phase 16: the BoardUI look, after base.css
import './styles/refresh.css'; // Phase 21: the references refresh, after boardui.css
import './styles/timeline.css'; // Phase 23: direction A, after refresh.css
import './styles/soft.css'; // Phase 24: soft cards and the blue top on Home, after timeline.css
import './styles/daybreak.css'; // Phase 27: the sky, glass, sun and liquid tiles, after soft.css
import './styles/entry.css'; // Phase 44: the setup pages, after daybreak.css
import './styles/sheet.css'; // Phase 57: dialogs as sheets on phones
import './styles/budgetpdf.css'; // Phase 43: a budget from a PDF
import './styles/settings.css'; // Phase 37: the Settings list and its sections
import './styles/moremenu.css'; // Phase 46: what the menu button opens on phones
import './styles/txpage.css'; // Phase 47: a transaction's page
import './styles/unlock.css'; // Phase 48: the unlock page
import './styles/clearglass.css'; // Clear glass on the Budget screen, after daybreak.css
import './styles/plain.css'; // Phase 64: explanations, notes and touch sizes, last
import { captureInstallPrompt } from './platform/persistence';
import { watchForUpdates } from './platform/update';
import { watchUnload } from './lib/unsaved';
import { UpdateBanner } from './ui/UpdateBanner';
import { BehindBanner } from './ui/BehindBanner';
import { installDetails } from './lib/moves';
import { installPress } from './ui/press';
import { installClickThrough } from './lib/clickThrough';
import { initLanguage, LanguageRoot } from './state/language';

(window as unknown as { __clarityModuleLoaded?: boolean }).__clarityModuleLoaded = true;
initLanguage(); // Phase 20: before the first render
captureInstallPrompt();
watchForUpdates();
installClickThrough(); // before every other listener
installPress();
installDetails(); // Phase 57: what is tapped gives way
watchUnload(); // Phase 12B: asks before a reload that would lose something

/** Any unexpected error shows a message with a way out, never a blank page. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (this.state.error) return <StartupProblem message={tr(`Something went wrong (${this.state.error.name}: ${this.state.error.message.slice(0, 160)}). Your saved data is not affected.`, `Algo salió mal (${this.state.error.name}: ${this.state.error.message.slice(0, 160)}). Tus datos guardados no se ven afectados.`)} />;
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Phase 16: Animate UI (Motion) follows the reduced-motion setting: no movement, values change at once */}
    <MotionConfig reducedMotion="user">
    <ErrorBoundary>
      <SessionProvider>
        <ToastProvider>
          <LanguageRoot>
            <Drawer.Provider><App /></Drawer.Provider>
            <UpdateBanner />
            <BehindBanner />
          </LanguageRoot>
        </ToastProvider>
      </SessionProvider>
    </ErrorBoundary>
    </MotionConfig>
  </StrictMode>,
);
