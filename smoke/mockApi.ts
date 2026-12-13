import { store } from './store';
import type { DetoxDay, DetoxProgram } from '../src/types';
const gate = () => { if (store.failWith) throw new Error(store.failWith); };
export async function fetchDetoxProgram() { gate(); return store.program; }
export async function fetchDetoxDays() { gate(); return store.days; }
export async function upsertDetoxProgram(_u: string, p: DetoxProgram) { gate(); store.calls.push(`program:${p.tier}:${p.level}:${p.level_since}`); store.program = p; return p; }
export async function deleteDetoxProgram() { gate(); store.calls.push('program:delete'); store.program = null; }
export async function upsertDetoxDay(_u: string, d: DetoxDay) { gate(); store.calls.push(`day:${d.day}:${d.done.join('+')}:${d.craving ?? '-'}`); store.days = [...store.days.filter((x) => x.day !== d.day), d]; return d; }
