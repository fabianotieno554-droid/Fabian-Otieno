import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { AudioGuideProvider } from './context/AudioGuideContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Register PWA service worker for offline booking receipt & travel tips caching
registerSW({
  immediate: true,
  onRegistered(r) {
    if (r) {
      console.log('KenyaQuest Safari PWA service worker registered');
    }
  },
  onRegisterError(error) {
    console.warn('PWA service worker registration:', error);
  },
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <CurrencyProvider>
          <AuthProvider>
            <NotificationProvider>
              <AudioGuideProvider>
                <App />
              </AudioGuideProvider>
            </NotificationProvider>
          </AuthProvider>
        </CurrencyProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
