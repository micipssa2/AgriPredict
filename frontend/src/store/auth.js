import { create } from 'zustand'

export const useAuth = create((set) => ({
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  token: localStorage.getItem('token'),

  setSession: (user, token) => {
    localStorage.setItem('user', JSON.stringify(user))
    localStorage.setItem('token', token)
    set({ user, token })
  },

  logout: () => {
    localStorage.removeItem('user')
    localStorage.removeItem('token')
    set({ user: null, token: null })
  },

  hasRole: (role) => {
    const u = JSON.parse(localStorage.getItem('user') || 'null')
    if (!u) return false
    return (u.roles || []).includes(role) || (u.roles || []).includes('admin')
  },
}))
