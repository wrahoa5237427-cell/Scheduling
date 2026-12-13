import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider';
import { useTimer } from '../features/focus/TimerProvider';
import { useAutoPlan } from '../features/today/useAutoPlan';
import { formatClock } from '../lib/format';
import { getThemePref, resolveTheme, setThemePref } from '../lib/theme';
import { remainingSeconds } from '../lib/timer';
import {
  BrandMark, IconCalendar, IconChart, IconFolder, IconHome, IconLogout, IconMoon, IconMore, IconPhone, IconSliders, IconSun,
  IconHourglass, IconTarget, IconTasks, IconTimer,
} from './icons';

const NAV_MAIN = [
  { to: '/', label: 'Hôm nay', icon: IconHome, end: true },
  { to: '/week', label: 'Tuần', icon: IconCalendar, end: false },
  { to: '/focus', label: 'Focus', icon: IconTimer, end: false },
  { to: '/tasks', label: 'Việc', icon: IconTasks, end: false },
];
const NAV_MORE = [
  { to: '/goals', label: 'Mục tiêu', icon: IconTarget, end: false },
  { to: '/countdown', label: 'Đếm ngược', icon: IconHourglass, end: false },
  { to: '/progress', label: 'Tiến độ', icon: IconChart, end: false },
  { to: '/projects', label: 'Dự án', icon: IconFolder, end: false },
  { to: '/detox', label: 'Trại cai nghiện', icon: IconPhone, end: false },
  { to: '/settings', label: 'Cài đặt', icon: IconSliders, end: false },
];

const TABS = [
  { to: '/', label: 'Hôm nay', icon: IconHome, end: true },
  { to: '/week', label: 'Tuần', icon: IconCalendar, end: false },
  { to: '/focus', label: 'Focus', icon: IconTimer, end: false },
  { to: '/tasks', label: 'Việc', icon: IconTasks, end: false },
  { to: '/more', label: 'Khác', icon: IconMore, end: false },
];

function TimerChip() {
  const { timer, nowMs } = useTimer();
  if (!timer) return null;
  const rem = remainingSeconds(timer, nowMs);
  const running = timer.runningSince !== null;
  return (
    <Link to="/focus" className="timer-chip" aria-label="Quay lại phiên đang học">
      <span className={running ? 'pulse-dot is-live' : 'pulse-dot'} aria-hidden="true" />
      {running ? 'Đang học' : 'Tạm dừng'}
      <span className="num">
        {rem < 0 ? '+' : ''}
        {formatClock(Math.abs(rem))}
      </span>
    </Link>
  );
}

export function ThemeButton() {
  const [resolved, setResolved] = useState(() => resolveTheme(getThemePref()));
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={next === 'dark' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng'}
      onClick={() => {
        setThemePref(next);
        setResolved(next);
      }}
    >
      {resolved === 'dark' ? <IconSun /> : <IconMoon />}
    </button>
  );
}

export function Layout() {
  const { session, signOut } = useAuth();
  useAutoPlan(); // lịch tự theo kịp thực tế ở mọi trang
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Bỏ qua điều hướng
      </a>
      <aside className="sidebar">
        <Link to="/" className="brand">
          <BrandMark />
          Lịch học
        </Link>
        <TimerChip />
        <nav className="nav" aria-label="Chính">
          {NAV_MAIN.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-link">
              <Icon />
              {label}
            </NavLink>
          ))}
        </nav>
        <nav className="nav" aria-label="Quản lý">
          <p className="nav-label">Quản lý</p>
          {NAV_MORE.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-link">
              <Icon />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <p className="userline" title={session?.user.email ?? ''}>
            {session?.user.email}
          </p>
          <div className="cluster">
            <ThemeButton />
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => void signOut()}>
              <IconLogout size={18} />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <Link to="/" className="brand">
            <BrandMark size={24} />
            Lịch học
          </Link>
          <div className="cluster">
            <TimerChip />
            <ThemeButton />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      <nav className="tabbar" aria-label="Chính (di động)">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="tab">
            <Icon size={22} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
