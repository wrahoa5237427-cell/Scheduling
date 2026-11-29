import { useMemo } from 'react';
import { useData } from '../../data/DataProvider';
import type { ExpData } from '../../engine/experiments';

/** Gom dữ liệu cần cho engine thử nghiệm từ kho dữ liệu chung. */
export function useExpData(): ExpData {
  const { entries, driftLogs, driftDays, urges, dayStates } = useData();
  return useMemo(() => ({ entries, logs: driftLogs, days: driftDays, urges, dayStates }), [entries, driftLogs, driftDays, urges, dayStates]);
}
