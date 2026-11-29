import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark, IconAlert } from '../../components/icons';
import { Notice } from '../../components/ui';
import { useAuth } from './AuthProvider';

type Mode = 'signin' | 'signup' | 'reset';

export function LoginPage() {
  const { signIn, signUp, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function go(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'signin') {
        const err = await signIn(email.trim(), password);
        if (err) setError(err);
      } else if (mode === 'signup') {
        const res = await signUp(email.trim(), password);
        if (res.error) setError(res.error);
        else if (res.needsConfirm) setInfo('Đã tạo tài khoản. Hãy mở email để xác nhận, sau đó đăng nhập.');
      } else {
        const err = await resetPassword(email.trim());
        if (err) setError(err);
        else setInfo('Nếu email này có tài khoản, liên kết đặt lại mật khẩu đã được gửi. Hãy kiểm tra cả thư rác.');
      }
    } catch {
      setError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';
  return (
    <main className="center-screen">
      <div className="auth-box">
        <div className="brand" style={{ padding: 0 }}>
          <BrandMark />
          Lịch học
        </div>
        <h1>{isReset ? 'Quên mật khẩu' : isSignup ? 'Tạo tài khoản' : 'Đăng nhập'}</h1>
        <p className="page-sub">
          {isReset
            ? 'Nhập email của tài khoản, web sẽ gửi liên kết để đặt mật khẩu mới.'
            : 'Xếp thời gian tự học vào khoảng trống thật trong tuần của bạn.'}
        </p>
        <form className="form" onSubmit={onSubmit}>
          <div className="field">
            <label className="label" htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {!isReset && (
            <div className="field">
              <label className="label" htmlFor="password">Mật khẩu{isSignup ? ' (ít nhất 8 ký tự)' : ''}</label>
              <input
                id="password"
                className="input"
                type="password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
                minLength={isSignup ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {error && (
            <p className="field-error" role="alert">
              <IconAlert size={18} />
              {error}
            </p>
          )}
          {info && <Notice tone="ok">{info}</Notice>}
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
            {busy ? 'Đang xử lý…' : isReset ? 'Gửi liên kết' : isSignup ? 'Tạo tài khoản' : 'Đăng nhập'}
          </button>
        </form>
        {mode === 'signin' && (
          <p>
            <button type="button" className="link-btn" onClick={() => go('reset')}>
              Quên mật khẩu?
            </button>
          </p>
        )}
        <p>
          {isReset ? (
            <button type="button" className="link-btn" onClick={() => go('signin')}>
              Quay lại đăng nhập
            </button>
          ) : (
            <>
              {isSignup ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? '}
              <button type="button" className="link-btn" onClick={() => go(isSignup ? 'signin' : 'signup')}>
                {isSignup ? 'Đăng nhập' : 'Tạo tài khoản'}
              </button>
            </>
          )}
        </p>
        <p className="legal-note">
          Khi dùng Lịch học, bạn đồng ý với <Link to="/terms">Điều khoản sử dụng</Link> và <Link to="/privacy">Chính sách quyền riêng tư</Link>.
        </p>
      </div>
    </main>
  );
}
