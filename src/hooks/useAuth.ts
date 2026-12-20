import { useEffect, useRef, useState } from 'react';
import { useAuth as useClerkAuth, useUser } from '@clerk/expo';
import NetInfo from '@react-native-community/netinfo';
import { getSession, saveSession, type Session } from '../db/session';
import { getIsSigningOut, subscribeIsSigningOut } from '../utils/authBoundary';
import { subscribeSession } from '../utils/sessionEvents';
import { isUuid } from '../utils/uuid';

/** Screens consume the same device-local owner; only the app root binds Clerk to it. */
export function useAuth(bindSession = false) {
  const { userId, isLoaded, isSignedIn } = useClerkAuth();
  const { user: clerkUser } = useUser();
  const [session, setSession] = useState<Session>(null);
  const [read, setRead] = useState(false);
  const [offline, setOffline] = useState(false);
  const [signingOut, setSigningOut] = useState(getIsSigningOut);
  const currentSubject = useRef<string | null | undefined>(userId);
  currentSubject.current = userId;

  useEffect(() => {
    let active = true;
    let revision = 0;
    const unsubscribe = subscribeSession((next) => {
      revision++;
      setSession(next);
      setRead(true);
    });
    const unsubscribeSignOut = subscribeIsSigningOut(setSigningOut);
    const connectivity = (state: Awaited<ReturnType<typeof NetInfo.fetch>>) => {
      if (active) setOffline(state.isConnected === false || state.isInternetReachable === false);
    };
    const unsubscribeNet = NetInfo.addEventListener(connectivity);
    void NetInfo.fetch()
      .then(connectivity)
      .catch(() => {});
    void getSession().then((initial) => {
      if (!active || revision > 0) return;
      setSession(initial);
      setRead(true);
    });
    return () => {
      active = false;
      unsubscribe();
      unsubscribeSignOut();
      unsubscribeNet();
    };
  }, []);

  useEffect(() => {
    if (!bindSession || !read || signingOut || !isSignedIn || !userId || clerkUser?.id !== userId)
      return;
    let active = true;
    const email =
      clerkUser.primaryEmailAddress?.emailAddress ??
      clerkUser.emailAddresses[0]?.emailAddress ??
      '';
    const image = clerkUser.imageUrl || null;
    void saveSession(
      userId,
      clerkUser.fullName || clerkUser.firstName || '',
      email,
      image,
      image,
      userId,
      () => active && currentSubject.current === userId && !getIsSigningOut()
    ).catch((error: unknown) => {
      if (__DEV__) console.warn('[useAuth] Could not open device account', error);
    });
    return () => {
      active = false;
    };
  }, [bindSession, clerkUser, isSignedIn, read, signingOut, userId]);

  const verified = !!session?.clerk_id && isUuid(session.id);
  const matches = isSignedIn && userId === session?.clerk_id;
  const previousOfflineSession = !isLoaded && !userId && offline;
  const user = !signingOut && verified && (matches || previousOfflineSession) ? session : null;
  return { user, loading: !read || (!signingOut && (isSignedIn ? !user : !isLoaded && !offline)) };
}

export const useAuthSyncOnLogin = (_user: unknown) => {};
