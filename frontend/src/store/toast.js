import { create } from 'zustand'

export const useToast = create((set, get) => ({
  toasts: [],
  push: (kind, message, duration = 4000) => {
    const id = Date.now() + Math.random()
    set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }))
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
    }, duration)
  },
  success: (m) => get().push('success', m),
  error: (m) => get().push('error', m, 6000),
  warning: (m) => get().push('warning', m),
  info: (m) => get().push('info', m),
}))
