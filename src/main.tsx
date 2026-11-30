import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

async function registerServiceWorkerSafely() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  // Skip SW registration inside embedded cross-origin preview iframes or auth-proxied dev hosts
  // where SW script requests receive HTTP redirects (disallowed by the ServiceWorker spec).
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (isInIframe) return;
  if (import.meta.env.DEV && /\.run\.app$/i.test(window.location.hostname)) return;

  const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';

  try {
    const probe = await fetch(swUrl, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'manual',
      credentials: 'same-origin',
    });

    const contentType = probe.headers.get('content-type') || '';
    if (
      !probe.ok ||
      probe.redirected ||
      probe.type === 'opaqueredirect' ||
      !contentType.toLowerCase().includes('javascript')
    ) {
      return;
    }

    registerSW({
      immediate: true,
      onRegisterError: () => {
        // Ignore non-fatal SW registration issues (e.g. private browsing or proxy redirects)
      },
    });
  } catch {
    // Ignore network probe errors when offline or blocked
  }
}

void registerServiceWorkerSafely();

createRoot(document.getElementById('root')!).render(<App />);
