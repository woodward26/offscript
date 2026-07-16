import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";
import { getSupabaseClient } from "../../lib/supabaseClient.js";
import { MagicLinkDialog } from "./MagicLinkDialog.jsx";

const AuthContext = createContext(null);
const unconfiguredClient = {
  auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithOtp: async () => ({ error: new Error("OffScript account services are not configured") }),
    signOut: async () => ({ error: null }),
  },
};

export function AuthProvider({
  children,
  client,
  fetchImpl = globalThis.fetch,
  turnstileSiteKey,
}) {
  const [session, setSession] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const sessionRef = useRef(null);
  const accountRequestRef = useRef(0);
  const mountedRef = useRef(false);
  const resolvedClient = useMemo(() => {
    if (client) return client;
    try {
      return getSupabaseClient();
    } catch {
      return unconfiguredClient;
    }
  }, [client]);

  const refreshAccount = useCallback(async (nextSession = sessionRef.current) => {
    const requestId = ++accountRequestRef.current;
    if (!nextSession?.access_token) {
      if (mountedRef.current) setAccount(null);
      return null;
    }

    const value = await authenticatedFetch(fetchImpl, nextSession, "/api/account/me");
    const isCurrentSession = sessionRef.current?.access_token === nextSession.access_token;
    if (mountedRef.current && requestId === accountRequestRef.current && isCurrentSession) {
      setAccount(value);
    }
    return value;
  }, [fetchImpl]);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;
    mountedRef.current = true;

    const applySession = async (nextSession) => {
      if (!active) return;
      accountRequestRef.current += 1;
      sessionRef.current = nextSession;
      setSession(nextSession);
      if (!nextSession) {
        setAccount(null);
        setLoading(false);
        return;
      }
      try {
        await refreshAccount(nextSession);
      } catch {
        if (active && sessionRef.current?.access_token === nextSession.access_token) setAccount(null);
      } finally {
        if (active && sessionRef.current?.access_token === nextSession.access_token) setLoading(false);
      }
    };

    const { data } = resolvedClient.auth.onAuthStateChange((_event, nextSession) => {
      authEventSeen = true;
      void applySession(nextSession);
    });

    resolvedClient.auth.getSession().then(({ data: sessionData }) => {
      if (!authEventSeen) return applySession(sessionData.session);
      return undefined;
    }).catch(() => {
      if (!active || authEventSeen) return;
      sessionRef.current = null;
      setSession(null);
      setAccount(null);
      setLoading(false);
    });

    return () => {
      active = false;
      mountedRef.current = false;
      accountRequestRef.current += 1;
      data.subscription.unsubscribe();
    };
  }, [resolvedClient, refreshAccount]);

  const signIn = useCallback(async (email, captchaToken) => {
    if (!captchaToken) throw new Error("Complete the human check to continue.");
    const { error } = await resolvedClient.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
        captchaToken,
      },
    });
    if (error) throw error;
  }, [resolvedClient]);

  const signOut = useCallback(async () => {
    const { error } = await resolvedClient.auth.signOut();
    if (error) throw error;
    accountRequestRef.current += 1;
    sessionRef.current = null;
    setSession(null);
    setAccount(null);
  }, [resolvedClient]);

  const requireSignIn = useCallback(() => {
    if (!sessionRef.current) {
      setDialogOpen(true);
      return false;
    }
    return true;
  }, []);

  const value = useMemo(() => ({
    session,
    account,
    loading,
    signIn,
    signOut,
    refreshAccount,
    requireSignIn,
  }), [session, account, loading, signIn, signOut, refreshAccount, requireSignIn]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      <MagicLinkDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSend={signIn}
        siteKey={turnstileSiteKey}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
