import type { DetoxDay, DetoxProgram, DriftDay, Urge } from '../src/types';
export const store: {
  program: DetoxProgram | null; days: DetoxDay[]; drift: DriftDay[]; urges: Urge[]; today: string;
  calls: string[]; toasts: string[]; failWith: string | null;
} = { program: null, days: [], drift: [], urges: [], today: '2026-12-12', calls: [], toasts: [], failWith: null };
