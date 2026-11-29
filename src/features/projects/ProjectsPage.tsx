import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { IconPlus } from '../../components/icons';
import { useToast } from '../../components/Toast';
import { AreaTag } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { areaMap } from '../../lib/areas';
import type { ProjectStatus } from '../../types';
import { ProjectDialog } from './ProjectDialog';

const STATUS_LABEL: Record<ProjectStatus, string> = { ACTIVE: 'Đang làm', COMPLETED: 'Đã xong', ARCHIVED: 'Lưu trữ' };

export function ProjectsPage() {
  const { projects, tasks, allAreas, editProject, removeProject } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const visible = projects.filter((p) => showAll || p.status === 'ACTIVE');

  async function onDelete(id: string, name: string) {
    if (!window.confirm(`Xóa dự án "${name}"? Các việc trong dự án vẫn được giữ lại.`)) return;
    if (await removeProject(id)) toast.info('Đã xóa dự án.');
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Dự án</h1>
          <p className="page-sub">Gom các việc cùng một mục đích lại với nhau.</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            <IconPlus size={18} />
            Thêm dự án
          </button>
        </div>
      </header>
      <label className="row" style={{ paddingTop: 0 }}>
        <input type="checkbox" className="check" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        Hiện cả dự án đã xong và lưu trữ
      </label>
      {visible.length === 0 ? (
        <EmptyState title="Chưa có dự án nào">Tạo dự án khi bạn có một mục tiêu cần nhiều việc nhỏ để hoàn thành.</EmptyState>
      ) : (
        <ul className="project-grid">
          {visible.map((p) => {
            const mine = tasks.filter((t) => t.project_id === p.id);
            const done = mine.filter((t) => t.status === 'DONE').length;
            return (
              <li key={p.id} className="project-row">
                <div className="row-main">
                  <div className="row-title">{p.name}</div>
                  <div className="row-meta">
                    <AreaTag area={areaById.get(p.area_id)} />
                    <span>{STATUS_LABEL[p.status]}</span>
                    <span className="num">
                      {done}/{mine.length} việc xong
                    </span>
                  </div>
                  {p.description && <p className="muted">{p.description}</p>}
                </div>
                <div className="cluster">
                  {p.status === 'ACTIVE' ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void editProject(p.id, { status: 'COMPLETED' })}>
                      Đánh dấu xong
                    </button>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void editProject(p.id, { status: 'ACTIVE' })}>
                      Mở lại
                    </button>
                  )}
                  {p.status !== 'ARCHIVED' && (
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => void editProject(p.id, { status: 'ARCHIVED' })}>
                      Lưu trữ
                    </button>
                  )}
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => void onDelete(p.id, p.name)}>
                    Xóa
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ProjectDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
