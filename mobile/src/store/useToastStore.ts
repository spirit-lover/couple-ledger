import { create } from 'zustand';

export type ToastType = 'info' | 'success' | 'error';

interface ToastState {
  visible: boolean;
  message: string;
  type: ToastType;
  timerId: ReturnType<typeof setTimeout> | null;
  showToast: (message: string, type?: ToastType) => void;
  hideToast: () => void;
}

/**
 * 全局单次消息提示状态仓库：供统一请求层与页面交互共用，避免重复弹窗干扰用户
 */
export const useToastStore = create<ToastState>((set, get) => ({
  visible: false,
  message: '',
  type: 'info',
  timerId: null,
  showToast: (message: string, type: ToastType = 'info') => {
    const prevTimer = get().timerId;
    if (prevTimer) {
      clearTimeout(prevTimer);
    }
    const nextTimer = setTimeout(() => {
      set({ visible: false, timerId: null });
    }, 2800);
    set({
      visible: true,
      message,
      type,
      timerId: nextTimer,
    });
  },
  hideToast: () => {
    const prevTimer = get().timerId;
    if (prevTimer) {
      clearTimeout(prevTimer);
    }
    set({ visible: false, timerId: null });
  },
}));

/**
 * 便捷触发全局单次消息提示
 */
export function showToast(message: string, type: ToastType = 'info') {
  useToastStore.getState().showToast(message, type);
}
