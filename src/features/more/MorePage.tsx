import { Link } from 'react-router-dom';
import { IconChart, IconFolder, IconHourglass, IconLogout, IconPhone, IconSliders, IconTarget } from '../../components/icons';
import { useAuth } from '../auth/AuthProvider';

const LINKS = [
  { to: '/goals', label: 'Mục tiêu và lĩnh vực', icon: IconTarget },
  { to: '/countdown', label: 'Đếm ngược', icon: IconHourglass },
  { to: '/progress', label: 'Tiến độ', icon: IconChart },
  { to: '/projects', label: 'Dự án', icon: IconFolder },
  { to: '/environment', label: 'Dọn môi trường', icon: IconPhone },
  { to: '/settings', label: 'Cài đặt', icon: IconSliders },
];

export function MorePage() {
  const { session, signOut } = useAuth();
  return (
    <div className="page page-narrow">
      <header className="page-head">
        <h1>Khác</h1>
      </header>
      <ul className="rows">
        {LINKS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="row nav-link">
              <Icon />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="stack-sm" style={{ marginTop: 32 }}>
        <p className="muted">{session?.user.email}</p>
        <div>
          <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
            <IconLogout size={18} />
            Đăng xuất
          </button>
        </div>
        <p className="legal-note">
          <Link to="/privacy">Quyền riêng tư</Link> · <Link to="/terms">Điều khoản sử dụng</Link>
        </p>
      </div>
    </div>
  );
}
