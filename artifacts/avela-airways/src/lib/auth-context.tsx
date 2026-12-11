import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthError, Session, User } from "@supabase/supabase-js";
import { authRedirectUrl, supabase, supabaseConfigured } from "@/lib/supabase";

type ActionResult = { ok: true; message?: string } | { ok: false; message: string };
type AuthValue = {
  user: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<ActionResult>;
  signUp: (email: string, password: string) => Promise<ActionResult>;
  signOut: () => Promise<ActionResult>;
};

const AuthContext = createContext<AuthValue | null>(null);

function messageFor(error: AuthError) {
  return error.message || "Supabase could not complete that request.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  const queryClient = useQueryClient();
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    let authEventReceived = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      if (active) {
        setSession(nextSession);
        setLoading(false);
      }
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (!error && !authEventReceived) setSession(data.session);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const userId = session?.user.id ?? null;
    if (previousUserId.current && previousUserId.current !== userId) {
      void queryClient.cancelQueries({ queryKey: ["account-bookings"] });
      queryClient.removeQueries({ queryKey: ["account-bookings"] });
      void queryClient.cancelQueries({ queryKey: ["account-destination-favorites"] });
      queryClient.removeQueries({ queryKey: ["account-destination-favorites"] });
    }
    previousUserId.current = userId;
  }, [queryClient, session?.user.id]);

  const value = useMemo<AuthValue>(() => ({
    user: session?.user ?? null,
    loading,
    configured: supabaseConfigured,
    async signIn(email, password) {
      if (!supabase) return { ok: false, message: "Supabase is not configured for this app." };
      try {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return error ? { ok: false, message: messageFor(error) } : { ok: true };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Sign-in failed. Please try again." };
      }
    },
    async signUp(email, password) {
      if (!supabase) return { ok: false, message: "Supabase is not configured for this app." };
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: authRedirectUrl() },
        });
        if (error) return { ok: false, message: messageFor(error) };
        return data.session
          ? { ok: true }
          : { ok: true, message: "Check your email for a confirmation link before signing in." };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Account creation failed. Please try again." };
      }
    },
    async signOut() {
      if (!supabase) return { ok: false, message: "Supabase is not configured for this app." };
      try {
        const { error } = await supabase.auth.signOut();
        return error ? { ok: false, message: messageFor(error) } : { ok: true };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Sign-out failed. Please try again." };
      }
    },
  }), [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
