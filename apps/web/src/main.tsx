import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { App, StartupProblem } from './App';
import { SessionProvider } from './state/session';
import { ToastProvider } from './ui/Toast';
import './styles/tokens.css';
import './styles/base.css';
import './styles/boardui.css'; // Phase 16: the BoardUI look, after base.css
import { captureInstallPrompt } from './platform/persistence';
import { watchForUpdates } from './platform/update';
import { UpdateBanner } from './ui/UpdateBanner';

(window as unknown as { __clarityModuleLoaded?: boolean }).__clarityModuleLoaded = true;
captureInstallPrompt();
watchForUpdates();

/** Any unexpected error shows a message with a way out, never a blank page. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (this.state.error) return <StartupProblem message={`Something went wrong (${this.state.error.name}: ${this.state.error.message.slice(0, 160)}). Your saved data is not affected.`} />;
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
          <App />
          <UpdateBanner />
        </ToastProvider>
      </SessionProvider>
    </ErrorBoundary>
    </MotionConfig>
  </StrictMode>,
);
