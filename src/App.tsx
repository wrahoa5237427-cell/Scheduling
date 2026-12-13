import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Skeleton } from './components/ui';
import { DataProvider, useData } from './data/DataProvider';
import { useAuth } from './features/auth/AuthProvider';
import { LoginPage } from './features/auth/LoginPage';
import { FocusPage } from './features/focus/FocusPage';
import { TimerProvider } from './features/focus/TimerProvider';
import { MorePage } from './features/more/MorePage';
import { NotFoundPage } from './features/NotFoundPage';
import { TasksPage } from './features/tasks/TasksPage';
import { TodayPage } from './features/today/TodayPage';
import { isConfigured } from './lib/supabase';

// Các trang nặng hơn hoặc ít dùng được tách gói, chỉ tải khi mở.
const WeekPage = lazy(() => import('./features/week/WeekPage').then((m) => ({ default: m.WeekPage })));
const GoalsPage = lazy(() => import('./features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const ProgressPage = lazy(() => import('./features/progress/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const ProjectsPage = lazy(() => import('./features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PausePage = lazy(() => import('./features/pause/PausePage').then((m) => ({ default: m.PausePage })));
const EnvironmentPage = lazy(() => import('./features/environment/EnvironmentPage').then((m) => ({ default: m.EnvironmentPage })));
const DetoxPage = lazy(() => import('./features/detox/DetoxPage').then((m) => ({ default: m.DetoxPage })));
const SetupPage = lazy(() => import('./features/onboarding/SetupPage').then((m) => ({ default: m.SetupPage })));
const CountdownPage = lazy(() => import('./features/countdown/CountdownPage').then((m) => ({ default: m.CountdownPage })));
const ResetPasswordPage = lazy(() => import('./features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const PrivacyPage = lazy(() => import('./features/legal/LegalPages').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./features/legal/LegalPages').then((m) => ({ default: m.TermsPage })));

function ConfigMissing() {
  return (
    <main className="center-screen">
      <div className="error-box">
        <h1>Thiếu cấu hình</h1>
        <p className="page-sub">Ứng dụng chưa có thông tin kết nối Supabase. Thêm hai biến môi trường rồi build lại:</p>
        <p><code>VITE_SUPABASE_URL</code></p>
        <p><code>VITE_SUPABASE_PUBLISHABLE_KEY</code></p>
      </div>
    </main>
  );
}

function PageFallback() {
  return (
    <div className="page" aria-busy="true">
      <div className="stack-sm">
        <Skeleton height={36} width="40%" />
        <Skeleton height={160} />
        <Skeleton height={80} />
      </div>
    </div>
  );
}

/** Chờ dữ liệu tải xong; nếu lỗi, giải thích rõ và gợi ý cách sửa thay vì màn hình trắng. */
function DataGate({ children }: { children: ReactNode }) {
  const { status, error, reload } = useData();
  if (status === 'loading') {
    return (
      <div className="center-screen" aria-busy="true" aria-label="Đang tải">
        <div className="auth-box">
          <Skeleton height={32} width="50%" />
          <Skeleton height={120} />
          <Skeleton height={60} />
        </div>
      </div>
    );
  }
  if (status === 'error') {
    const schema = /does not exist|schema cache|could not find|column|relation/i.test(error ?? '');
    return (
      <main className="center-screen">
        <div className="error-box">
          <h1>Chưa tải được dữ liệu</h1>
          <p className="muted">{error}</p>
          {schema && (
            <p>
              Có vẻ cơ sở dữ liệu chưa được cài đặt. Hãy chạy file{' '}
              <code>supabase/migrations/20261201000000_schema.sql</code> trong Supabase SQL Editor (trên project mới), rồi tải lại trang.
            </p>
          )}
          <div>
            <button type="button" className="btn btn-primary" onClick={() => void reload()}>Thử lại</button>
          </div>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}

export default function App() {
  const { session, loading } = useAuth();
  if (!isConfigured) return <ConfigMissing />;
  if (loading) {
    return (
      <div className="center-screen" aria-busy="true">
        <p className="muted">Đang tải…</p>
      </div>
    );
  }
  if (!session) {
    // Điều khoản và quyền riêng tư phải xem được khi chưa đăng nhập (đăng ký xong mới đồng ý thì quá muộn).
    return (
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="*" element={<LoginPage />} />
        </Routes>
      </Suspense>
    );
  }
  return (
    <DataProvider key={session.user.id}>
      <DataGate>
        <TimerProvider>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="setup" element={<SetupPage />} />
              <Route path="pause" element={<PausePage />} />
              <Route path="reset-password" element={<ResetPasswordPage />} />
              <Route path="privacy" element={<PrivacyPage />} />
              <Route path="terms" element={<TermsPage />} />
              <Route element={<Layout />}>
                <Route index element={<TodayPage />} />
                <Route path="week" element={<WeekPage />} />
                <Route path="focus" element={<FocusPage />} />
                <Route path="tasks" element={<TasksPage />} />
                <Route path="goals" element={<GoalsPage />} />
                <Route path="countdown" element={<CountdownPage />} />
                <Route path="progress" element={<ProgressPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="detox" element={<DetoxPage />} />
                <Route path="environment" element={<EnvironmentPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="more" element={<MorePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </Suspense>
        </TimerProvider>
      </DataGate>
    </DataProvider>
  );
}
