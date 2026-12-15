import { isChunkError, reloadOnce } from '../lib/chunkReload';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../lib/errorReport';

interface State {
  failed: boolean;
}

/** Bắt lỗi khi vẽ giao diện: hiện hướng dẫn tải lại thay cho trang trắng, và gửi báo lỗi kỹ thuật. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Bản cũ đang mở sau khi deploy: tải lại một lần thay vì bắt người dùng bấm.
    if (isChunkError(error) && reloadOnce()) return;
    void reportError(error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="center-screen">
        <div className="error-box">
          <h1>Có lỗi xảy ra</h1>
          <p className="muted">Trang vừa gặp sự cố. Hãy tải lại trang; nếu vẫn lỗi, thử lại sau ít phút.</p>
          <div>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Tải lại trang
            </button>
          </div>
        </div>
      </main>
    );
  }
}
