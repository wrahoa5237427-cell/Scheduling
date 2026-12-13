import { store } from './store';
export function useData() {
  return {
    userId: 'u1', today: store.today, urges: store.urges, driftDays: store.drift,
    saveDriftDay: async (day: string, minutes: number, pickups: number | null) => {
      store.calls.push(`saveDriftDay:${day}:${minutes}`);
      store.drift = [...store.drift.filter((d) => d.day !== day), { day, minutes, pickups }];
      return true;
    },
  };
}
