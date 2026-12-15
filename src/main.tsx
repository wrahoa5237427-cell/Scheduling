import { reloadOnce } from './lib/chunkReload';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { AuthProvider } from './features/auth/AuthProvider';
import { installErrorReporting } from './lib/errorReport';
import { initTheme } from './lib/theme';
import './styles/index.css';

initTheme();
installErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

// Bản cũ đang mở sau khi deploy: file trang mới không còn, nên tải lại một lần thay vì hiện màn hình lỗi.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnce();
});
