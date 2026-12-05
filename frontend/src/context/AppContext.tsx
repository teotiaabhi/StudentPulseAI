import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { api, setClientDataMode } from '@/services/api';
import { supabase } from '@/lib/supabase';
import type { UserProfile } from '@/types';

interface Toast {
  id: string;
  title: string;
  type: 'success' | 'error' | 'info';
}

interface AppContextValue {
  user: UserProfile | null;
  loadingUser: boolean;
  dataMode: 'demo' | 'real';
  setUser: (u: UserProfile | null) => void;
  setDataMode: (mode: 'demo' | 'real') => Promise<void>;
  refreshUser: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  toast: (title: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);
const supabaseConfigError =
  'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.local, then restart Vite.';

function getAuthErrorMessage(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (normalized.includes('email not confirmed')) return 'Confirm your email address before signing in.';
  if (normalized.includes('user already registered')) return 'An account already exists for this email. Try signing in.';
  return message;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [dataMode, setDataModeState] = useState<'demo' | 'real'>('demo');
  const [toasts, setToasts] = useState<Toast[]>([]);

  const setUser = useCallback((nextUser: UserProfile | null) => {
    setUserState(nextUser);
    const mode = nextUser?.data_mode ?? 'demo';
    setDataModeState(mode);
    setClientDataMode(mode, nextUser);
  }, []);

  const toast = useCallback((title: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      if (!supabase) {
        setUser(null);
        return;
      }
      const { data, error } = await supabase.auth.getSession();
      if (error) throw new Error('Could not read the Supabase session.');
      if (!data.session) {
        setUser(null);
        return;
      }
      const response = await api.me();
      setUser(response.user);
    } finally {
      setLoadingUser(false);
    }
  }, [setUser]);

  useEffect(() => {
    void refreshUser().catch(() => setUser(null));
    if (!supabase) return;

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setLoadingUser(false);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setTimeout(() => void refreshUser().catch(() => setUser(null)), 0);
      }
    });

    return () => data.subscription.unsubscribe();
  }, [refreshUser, setUser]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      throw new Error(supabaseConfigError);
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigError);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(getAuthErrorMessage(error.message));
    await refreshUser();
  }, [refreshUser]);

  const signUpWithEmail = useCallback(async (fullName: string, email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigError);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw new Error(getAuthErrorMessage(error.message));
    if (data.session) await refreshUser();
    return Boolean(data.session);
  }, [refreshUser]);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error(supabaseConfigError);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?flow=recovery`,
    });
    if (error) throw new Error(error.message);
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error(supabaseConfigError);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(error.message);
  }, []);

  const setDataMode = useCallback(
    async (mode: 'demo' | 'real') => {
      if (!user) throw new Error('Sign in before changing data mode.');
      const response = await api.updateDataMode(mode);
      setUser(response.user);
    },
    [setUser, user],
  );

  const logout = useCallback(async () => {
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw new Error('Could not sign out from this device.');
    }
    setUser(null);
    toast('Signed out', 'info');
  }, [setUser, toast]);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingUser,
        dataMode,
        setUser,
        setDataMode,
        refreshUser,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        updatePassword,
        logout,
        toast,
      }}
    >
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 pointer-events-none sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-lg shadow-slate-900/5"
          >
            {t.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
            {t.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />}
            {t.type === 'info' && <Info className="h-4 w-4 shrink-0 text-indigo-600" />}
            <span className="flex-1 font-medium">{t.title}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
