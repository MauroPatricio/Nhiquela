import React, { useEffect, useState, useCallback } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import api from '../hooks/createConnectionApi';
import {
  getNotificationPermission,
  isWebPushSupported,
  subscribeToWebPush,
  syncExistingWebPush,
} from '../utils/webPush';

function isIosSafariBrowser() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const ua = window.navigator?.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

function isStandaloneMode() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return Boolean(
    window.navigator?.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)')?.matches
  );
}

export default function PwaMobileShell({
  children,
  appName = 'NhiquelaPRO',
  subtitle = 'Instale o NhiquelaPRO no Ecrã Inicial do iPhone para gerir a sua loja',
}) {
  const { width } = useWindowDimensions();
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [subscribingPush, setSubscribingPush] = useState(false);

  const readCurrentUserId = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem('userData');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?._id || parsed?.id || null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const ensureMeta = (name, content) => {
      let el = document.querySelector(`meta[name="${name}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    ensureMeta('apple-mobile-web-app-capable', 'yes');
    ensureMeta('mobile-web-app-capable', 'yes');
    ensureMeta('apple-mobile-web-app-status-bar-style', 'default');
    ensureMeta('apple-mobile-web-app-title', appName);
    ensureMeta('theme-color', '#7F00FF');

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const storageKey = `@${appName.toLowerCase()}:ios_pwa_banner_dismissed`;
    let dismissed = false;
    try {
      dismissed = window.localStorage?.getItem(storageKey) === 'true';
    } catch {
      dismissed = false;
    }

    if (!dismissed && isIosSafariBrowser() && !isStandaloneMode()) {
      setShowIosBanner(true);
    }

    const pushKey = `@${appName.toLowerCase()}:webpush_prompt_dismissed`;
    let pushDismissed = false;
    try {
      pushDismissed = window.localStorage?.getItem(pushKey) === 'true';
    } catch {
      pushDismissed = false;
    }

    const syncPush = async () => {
      const uid = await readCurrentUserId();
      const perm = getNotificationPermission();
      if (perm === 'granted') {
        await syncExistingWebPush({ api, userId: uid });
        setShowPushPrompt(false);
      } else if (perm === 'default' && isWebPushSupported() && !pushDismissed) {
        setShowPushPrompt(true);
      }
    };

    syncPush();
    const interval = setInterval(async () => {
      if (getNotificationPermission() === 'granted') {
        const uid = await readCurrentUserId();
        if (uid) syncExistingWebPush({ api, userId: uid });
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [appName, readCurrentUserId]);

  if (Platform.OS !== 'web') {
    return children;
  }

  const dismissBanner = () => {
    setShowIosBanner(false);
    try {
      window.localStorage?.setItem(`@${appName.toLowerCase()}:ios_pwa_banner_dismissed`, 'true');
    } catch {
      // ignore
    }
  };

  const dismissPushPrompt = () => {
    setShowPushPrompt(false);
    try {
      window.localStorage?.setItem(`@${appName.toLowerCase()}:webpush_prompt_dismissed`, 'true');
    } catch {
      // ignore
    }
  };

  const handleEnablePush = async () => {
    if (subscribingPush) return;
    setSubscribingPush(true);
    try {
      const uid = await readCurrentUserId();
      await subscribeToWebPush({ api, userId: uid });
      setShowPushPrompt(false);
    } finally {
      setSubscribingPush(false);
    }
  };

  const isDesktop = width > 520;

  return (
    <View style={[styles.outerBackdrop, isDesktop && styles.desktopBackdrop]}>
      <View style={[styles.phoneFrame, isDesktop && styles.desktopFrame]}>
        {showIosBanner && (
          <View style={styles.iosBanner}>
            <View style={styles.iosBannerTextWrap}>
              <Text style={styles.iosBannerTitle}>Usar {appName} como App no iOS</Text>
              <Text style={styles.iosBannerDesc}>
                {subtitle}: toque em Partilhar <Ionicons name="share-outline" size={13} color="#7F00FF" /> e em &quot;Adicionar ao Ecrã Inicial&quot;.
              </Text>
            </View>
            <TouchableOpacity onPress={dismissBanner} style={styles.iosBannerClose}>
              <Ionicons name="close" size={18} color="#475569" />
            </TouchableOpacity>
          </View>
        )}
        {showPushPrompt && (
          <View style={styles.pushBanner}>
            <Ionicons name="notifications-outline" size={18} color="#7F00FF" />
            <Text style={styles.pushBannerText}>Ative as notificações para receber alertas de novos pedidos.</Text>
            <TouchableOpacity onPress={handleEnablePush} style={styles.pushEnableBtn} disabled={subscribingPush}>
              <Text style={styles.pushEnableBtnText}>{subscribingPush ? 'A ativar...' : 'Ativar'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={dismissPushPrompt} style={styles.iosBannerClose}>
              <Ionicons name="close" size={16} color="#64748B" />
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.appContent}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerBackdrop: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  desktopBackdrop: {
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneFrame: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  desktopFrame: {
    maxWidth: 430,
    width: '100%',
    height: '100%',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  appContent: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  iosBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F3FF',
    borderBottomWidth: 1,
    borderBottomColor: '#DDD6FE',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  iosBannerTextWrap: {
    flex: 1,
  },
  iosBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4C1D95',
    marginBottom: 2,
  },
  iosBannerDesc: {
    fontSize: 11,
    color: '#334155',
    lineHeight: 15,
  },
  iosBannerClose: {
    padding: 4,
  },
  pushBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF5FF',
    borderBottomWidth: 1,
    borderBottomColor: '#E9D5FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  pushBannerText: {
    flex: 1,
    fontSize: 11.5,
    color: '#334155',
    fontWeight: '600',
  },
  pushEnableBtn: {
    backgroundColor: '#7F00FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pushEnableBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
