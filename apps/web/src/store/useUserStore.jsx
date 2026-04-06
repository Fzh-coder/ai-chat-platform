import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useUserStore = create(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: {
        token: null,
        nickname: '',
        avatar: '',
        role: 'user',
      },
      token: null,
      loading: false,
      error: null,

      setLoading: (loading) => set({ loading }),
      setError: (error) => set({ error }),
      clearError: () => set({ error: null }),

      loginSuccess: (userData) => {
        set({
          isAuthenticated: true,
          user: userData,
          token: userData.token,
          loading: false,
          error: null,
        });
      },

      logout: () => {
        set({
          isAuthenticated: false,
          user: {},
          token: null,
          error: null,
        });
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        user: state.user,
        token: state.token,
      }),
      merge: (persistedState, currentState) => {
        const nextState = {
          ...currentState,
          ...(persistedState || {}),
        };
        return {
          ...nextState,
          isAuthenticated: Boolean(nextState.token),
        };
      },
    }
  )
);
