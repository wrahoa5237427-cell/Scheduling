import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';

export function NotFoundPage() {
  return (
    <div className="page page-narrow">
      <EmptyState
        title="Không tìm thấy trang này"
        action={
          <Link className="btn btn-primary" to="/">
            Về trang Hôm nay
          </Link>
        }
      >
        Đường dẫn có thể đã đổi hoặc gõ chưa đúng.
      </EmptyState>
    </div>
  );
}
