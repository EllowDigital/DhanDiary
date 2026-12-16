import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '@clerk/clerk-expo';
import { RootStackParamList } from '../types/navigation';
import { getSession } from '../db/session';
import { hasCompletedOnboarding } from '../utils/onboarding';
import { colors } from '../utils/design';

const bounded = async <T,>(task: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export default function SplashScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const auth = useAuth();
  const authRef = useRef(auth);
  authRef.current = auth;
  const { width, height } = useWindowDimensions();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const [session, onboarded, network] = await Promise.all([
        bounded(getSession(), 3000, null),
        bounded(hasCompletedOnboarding(), 2000, false),
        bounded(NetInfo.fetch(), 2000, null),
      ]);
      if (!active) return;
      const offline = network?.isConnected === false || network?.isInternetReachable === false;

      // Observe current authentication state rather than a stale render closure.
      const deadline = Date.now() + 5000;
      while (!offline && !authRef.current.isLoaded && active && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!active) return;
      const current = authRef.current;
      const matchingSession =
        session && (!session.clerk_id || !current.userId || session.clerk_id === current.userId);
      const canContinue = matchingSession && (offline || (current.isLoaded && current.isSignedIn));
      const route = canContinue ? 'Announcement' : session || onboarded ? 'Auth' : 'Onboarding';
      navigation.reset({ index: 0, routes: [{ name: route }] });
    };
    void init().catch(() => {
      if (active) navigation.reset({ index: 0, routes: [{ name: 'Auth' }] });
    });
    return () => {
      active = false;
    };
  }, [navigation]);

  const size = Math.min(108, Math.min(width, height) * 0.28);
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.topAccent} />
      <Animated.View style={[styles.content, { opacity }]}>
        <View style={[styles.logoBox, { width: size + 24, height: size + 24 }]}>
          <Image
            source={require('../../assets/splash-icon.png')}
            style={{ width: size, height: size }}
            resizeMode="contain"
          />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          DhanDiary
        </Text>
        <Text style={styles.subtitle}>Your money, clearly organized.</Text>
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingText} accessibilityLiveRegion="polite">
            Getting your workspace ready
          </Text>
        </View>
      </Animated.View>
      <Text style={styles.footer}>EllowDigital · Personal finance</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, justifyContent: 'center' },
  topAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: colors.primary,
  },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  logoBox: {
    borderRadius: 28,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -1 },
  subtitle: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 20 },
  loadingText: { color: colors.muted, fontSize: 13 },
  footer: { textAlign: 'center', color: colors.muted, fontSize: 12, padding: 16 },
});
