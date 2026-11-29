import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark, IconAlert } from '../../components/icons';
import { useToast } from '../../components/Toast';
import { useAuth } from './AuthProvider';

/**
 * Đặt mật khẩu mới. Liên kết trong email "quên mật khẩu" đưa người dùng về đây với một phiên đăng nhập tạm;
 * người đã đăng nhập bình thường cũng dùng được trang này để đổi mật khẩu.
 */
export function ResetPasswordPage() {
  const { session, setPassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError('Mật khẩu cần ít nhất 8 ký tự.');
    if (password !== confirm) return setError('Hai mật khẩu chưa giống nhau.');
    setBusy(true);
    setError(null);
    const err = await setPassword(password);
    setBusy(false);
    if (err) return setError(err);
    toast.info('Đã đổi mật khẩu.');
    navigate('/', { replace: true });
  }

  return (
    <main className="center-screen">
      <div className="auth-box">
        <div className="brand" style={{ padding: 0 }}>
          <BrandMark />
          Lịch học
        </div>
        <h1>Đặt mật khẩu mới</h1>
        <p className="page-sub">Cho tài khoản {session?.user.email}.</p>
        <form className="form" onSubmit={onSubmit}>
          <div className="field">
            <label className="label" htmlFor="new-password">
              Mật khẩu mới (ít nhất 8 ký tự)
            </label>
            <input
              id="new-password"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              data-autofocus
              onChange={(e) => setPw(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="confirm-password">
              Nhập lại mật khẩu mới
            </label>
            <input
              id="confirm-password"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {error && (
            <p className="field-error" role="alert">
              <IconAlert size={18} />
              {error}
            </p>
          )}
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'}
          </button>
        </form>
        <p>
          <Link to="/" className="link-btn">
            Quay lại
          </Link>
        </p>
      </div>
    </main>
  );
}
