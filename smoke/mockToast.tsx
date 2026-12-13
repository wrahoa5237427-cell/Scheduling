import { store } from './store';
export function useToast() {
  return { info: (m: string) => store.toasts.push(`info:${m}`), error: (m: string) => store.toasts.push(`error:${m}`) };
}
