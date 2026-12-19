import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { AuthContext, type AuthState } from "./auth-context";

export function AuthProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const userId = useRef<string | null>(null);
  const [state, setState] = useState<AuthState>({
    session: null,
    loading: Boolean(supabase),
  });

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (active)
        setState({ session: error ? null : data.session, loading: false });
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        if (userId.current !== (session?.user.id ?? null)) cache.clear();
        userId.current = session?.user.id ?? null;
        setState({ session, loading: false });
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [cache]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
