import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { Segmented } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { areaMap } from '../../lib/areas';
import { bucketTasks } from '../../lib/stats';
import type { Task } from '../../types';
import { QuickAdd } from './QuickAdd';
import { TaskDialog } from './TaskDialog';
import { TaskRow } from './TaskRow';

type Filter = 'today' | 'upcoming' | 'all' | 'done';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'upcoming', label: 'Sắp tới' },
  { value: 'all', label: 'Tất cả' },
  { value: 'done', label: 'Đã xong' },
];

export function TasksPage() {
  const { tasks, allAreas, today, setTaskDone } = useData();
  const [filter, setFilter] = useState<Filter>('today');
  const [editing, setEditing] = useState<Task | null>(null);
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const buckets = useMemo(() => bucketTasks(tasks, today), [tasks, today]);

  const groups: { title: string; items: Task[] }[] =
    filter === 'today'
      ? [
          { title: 'Đã qua hạn', items: buckets.overdue },
          { title: 'Hôm nay', items: buckets.today },
        ]
      : filter === 'upcoming'
        ? [{ title: 'Trong 7 ngày tới', items: buckets.upcoming }]
        : filter === 'done'
          ? [{ title: 'Đã xong', items: buckets.completed }]
          : [{ title: 'Tất cả', items: buckets.all }];
  const visible = groups.filter((g) => g.items.length > 0);

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <h1>Việc</h1>
      </header>
      <div className="stack">
        <QuickAdd defaultDue={filter === 'today' ? today : null} />
        <div>
          <div className="filters">
            <Segmented label="Lọc việc" options={FILTERS} value={filter} onChange={(v) => v && setFilter(v)} />
          </div>
          {visible.length === 0 ? (
            <EmptyState title={filter === 'done' ? 'Chưa có việc nào xong' : 'Không có việc nào ở đây'}>
              {filter === 'today'
                ? 'Không có việc nào đến hạn hôm nay. Thêm việc ở ô phía trên nếu cần.'
                : filter === 'upcoming'
                  ? 'Bảy ngày tới chưa có việc nào có hạn.'
                  : 'Việc bạn thêm sẽ hiện ở đây.'}
            </EmptyState>
          ) : (
            <div className="stack">
              {visible.map((g) => (
                <section key={g.title} className="section" aria-label={g.title}>
                  <div className="section-head">
                    <h2>{g.title}</h2>
                    <span className="muted num">{g.items.length} việc</span>
                  </div>
                  <ul className="rows">
                    {g.items.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        area={areaById.get(t.area_id)}
                        today={today}
                        onToggle={(done) => void setTaskDone(t.id, done)}
                        onEdit={() => setEditing(t)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
      <TaskDialog open={editing !== null} task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
