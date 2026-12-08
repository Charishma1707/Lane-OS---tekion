import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Role, User } from '@/types';

interface AuthState {
  token: string | null;
  user: User | null;
  hydrated: boolean; // false until localStorage has been read, so guards do not redirect too early
  login: (token: string, user: User) => void;
  logout: () => void;
  setHydrated: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      hydrated: false,
      login: (token, user) => set({ token, user }),
      logout: () => set({ token: null, user: null }),
      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: 'laneos-auth',
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => state?.setHydrated(),
    },
  ),
);

/** Each role has exactly one home: customers, technicians and admins never share a dashboard. */
export const homePathFor = (role?: Role): string => (role === 'ADMIN' ? '/admin' : role === 'TECHNICIAN' ? '/technician' : role === 'DEVELOPER' ? '/developer' : '/portal');
