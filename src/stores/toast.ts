import { create } from 'zustand';

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
  href?: string;
}

interface ToastStore {
  toasts: Toast[];
  push: (toast: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (toast) => {
    if (get().toasts.some((t) => t.message === toast.message)) return;
    const id = nextId++;
    set({ toasts: [...get().toasts.slice(-2), { ...toast, id }] });
    setTimeout(() => get().dismiss(id), toast.tone === 'error' ? 6000 : 4000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = (message: string, href?: string) => useToasts.getState().push({ message, tone: 'info', href });
export const toastError = (error: unknown, fallback = 'Something went wrong. Try again.') =>
  useToasts.getState().push({
    message: error instanceof Error && error.name === 'ClientError' ? error.message : fallback,
    tone: 'error',
  });
