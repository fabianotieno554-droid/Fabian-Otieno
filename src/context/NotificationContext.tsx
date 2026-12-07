import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppNotificationItem,
  NotificationCategory,
  NotificationTopicPreferences,
} from '../types/tour';
import { useAuth } from './AuthContext';

const PREFS_STORAGE_KEY = 'safariquest_push_prefs_v1';
const SEEN_IDS_STORAGE_KEY = 'safariquest_seen_notification_ids_v1';
const TOKEN_STORAGE_KEY = 'safariquest_session_token_v1';

const DEFAULT_TOPICS: NotificationTopicPreferences = {
  priceDrops: true,
  packageStatus: true,
  specialOffers: true,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function loadStoredPrefs(): {
  enabled: boolean;
  topics: NotificationTopicPreferences;
  watchedPackageIds: string[];
} {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed?.enabled),
        topics: {
          priceDrops: parsed?.topics?.priceDrops !== false,
          packageStatus: parsed?.topics?.packageStatus !== false,
          specialOffers: parsed?.topics?.specialOffers !== false,
        },
        watchedPackageIds: Array.isArray(parsed?.watchedPackageIds)
          ? parsed.watchedPackageIds
          : [],
      };
    }
  } catch {
    // Safe fallback
  }
  return {
    enabled: false,
    topics: { ...DEFAULT_TOPICS },
    watchedPackageIds: [],
  };
}

function saveStoredPrefs(prefs: {
  enabled: boolean;
  topics: NotificationTopicPreferences;
  watchedPackageIds: string[];
}): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

function loadSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_IDS_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.slice(0, 120));
    }
  } catch {
    // Safe fallback
  }
  return new Set();
}

function saveSeenIds(ids: Set<string>): void {
  try {
    localStorage.setItem(SEEN_IDS_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-120)));
  } catch {
    // Ignore storage errors
  }
}

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const token = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore
  }
  return headers;
}

export interface BroadcastNotificationPayload {
  category: NotificationCategory;
  title: string;
  body: string;
  packageId?: string;
  cityId?: string;
  badge?: string;
  oldPriceLabel?: string;
  newPriceLabel?: string;
}

interface NotificationContextValue {
  permission: NotificationPermission | 'unsupported';
  isSubscribed: boolean;
  pushTransport: 'webpush' | 'live-browser' | 'off';
  isSubscribing: boolean;
  topics: NotificationTopicPreferences;
  watchedPackageIds: string[];
  notifications: AppNotificationItem[];
  unreadCount: number;
  activeToast: AppNotificationItem | null;
  isDrawerOpen: boolean;
  streamConnected: boolean;
  statusMessage: string | null;
  enablePushNotifications: (customTopics?: NotificationTopicPreferences) => Promise<boolean>;
  disablePushNotifications: () => Promise<void>;
  updateTopics: (nextTopics: NotificationTopicPreferences) => Promise<void>;
  toggleWatchPackage: (packageId: string) => Promise<boolean>;
  sendTestNotification: () => Promise<AppNotificationItem | null>;
  broadcastAdminNotification: (
    payload: BroadcastNotificationPayload
  ) => Promise<{ notification: AppNotificationItem; delivered: number }>;
  markAllRead: () => void;
  dismissToast: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  clearStatusMessage: () => void;
  onSelectNotificationTarget?: (item: AppNotificationItem) => void;
  setOnSelectNotificationTarget: (cb: ((item: AppNotificationItem) => void) | undefined) => void;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { refreshPackages } = useAuth();
  const initialPrefs = useMemo(() => loadStoredPrefs(), []);

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const [isSubscribed, setIsSubscribed] = useState<boolean>(initialPrefs.enabled);
  const [pushTransport, setPushTransport] = useState<'webpush' | 'live-browser' | 'off'>(
    initialPrefs.enabled ? 'live-browser' : 'off'
  );
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [topics, setTopics] = useState<NotificationTopicPreferences>(initialPrefs.topics);
  const [watchedPackageIds, setWatchedPackageIds] = useState<string[]>(
    initialPrefs.watchedPackageIds
  );
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => loadSeenIds());
  const [activeToast, setActiveToast] = useState<AppNotificationItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [streamConnected, setStreamConnected] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pushEndpointRef = useRef<string | null>(null);
  const selectHandlerRef = useRef<((item: AppNotificationItem) => void) | undefined>(undefined);
  const topicsRef = useRef(topics);
  const isSubscribedRef = useRef(isSubscribed);

  useEffect(() => {
    topicsRef.current = topics;
  }, [topics]);

  useEffect(() => {
    isSubscribedRef.current = isSubscribed;
  }, [isSubscribed]);

  const setOnSelectNotificationTarget = useCallback(
    (cb: ((item: AppNotificationItem) => void) | undefined) => {
      selectHandlerRef.current = cb;
    },
    []
  );

  // Sync permission & existing PushManager subscription on mount (no permission prompt!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('Notification' in window) {
      setPermission(Notification.permission);
    }

    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker.ready
        .then(async (reg) => {
          const existingSub = await reg.pushManager.getSubscription();
          if (existingSub) {
            pushEndpointRef.current = existingSub.endpoint;
            if (Notification.permission === 'granted') {
              setIsSubscribed(true);
              setPushTransport('webpush');
            }
          }
        })
        .catch(() => {
          // Non-fatal in environments without SW ready
        });
    }
  }, []);

  // Trigger a native browser/OS notification safely (tagged for dedup with background Web Push)
  const triggerBrowserNotification = useCallback(async (item: AppNotificationItem) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const notifOptions: NotificationOptions = {
      body: item.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: item.id,
      data: {
        url: item.url,
        packageId: item.packageId || null,
        category: item.category,
        id: item.id,
      },
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(item.title, notifOptions);
          return;
        }
      }
      const n = new Notification(item.title, notifOptions);
      n.onclick = () => {
        window.focus();
        selectHandlerRef.current?.(item);
        n.close();
      };
    } catch {
      // Fallback to in-app toast if native notification call is disallowed by sandbox
    }
  }, []);

  // Load initial notification history from server
  useEffect(() => {
    fetch('/api/notifications/history', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
      })
      .catch(() => {
        // Ignore initial history load errors
      });
  }, []);

  // Real-time Server-Sent Events connection for live price drops, offers, & package updates
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      es = new EventSource('/api/notifications/stream');

      es.addEventListener('connected', () => {
        setStreamConnected(true);
      });

      es.addEventListener('package_update', () => {
        void refreshPackages();
      });

      es.addEventListener('notification', (event) => {
        try {
          const item = JSON.parse((event as MessageEvent).data) as AppNotificationItem;
          if (!item || !item.id) return;

          setNotifications((prev) => {
            if (prev.some((existing) => existing.id === item.id)) {
              return prev;
            }
            return [item, ...prev].slice(0, 60);
          });

          const currentTopics = topicsRef.current;
          const matchesTopic =
            (item.category === 'price_drop' && currentTopics.priceDrops) ||
            (item.category === 'package_status' && currentTopics.packageStatus) ||
            (item.category === 'special_offer' && currentTopics.specialOffers);

          if (matchesTopic) {
            setActiveToast(item);
            if (isSubscribedRef.current && Notification.permission === 'granted') {
              void triggerBrowserNotification(item);
            }
          }
        } catch {
          // Ignore malformed event
        }
      });

      es.onerror = () => {
        setStreamConnected(false);
        es?.close();
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      setStreamConnected(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [refreshPackages, triggerBrowserNotification]);

  // Listen for Service Worker notification click messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'SAFARIQUEST_NOTIFICATION_CLICK') {
        const pkgId = event.data.packageId;
        const target = document.getElementById('packages');
        target?.scrollIntoView({ behavior: 'smooth' });
        if (pkgId) {
          const match = notifications.find((n) => n.packageId === pkgId);
          if (match) {
            selectHandlerRef.current?.(match);
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, [notifications]);

  // Auto-hide floating toast banner after 6.5 seconds
  useEffect(() => {
    if (!activeToast) return;
    const timer = window.setTimeout(() => setActiveToast(null), 6500);
    return () => window.clearTimeout(timer);
  }, [activeToast]);

  const enablePushNotifications = useCallback(
    async (customTopics?: NotificationTopicPreferences): Promise<boolean> => {
      setStatusMessage(null);
      if (typeof window === 'undefined' || !('Notification' in window)) {
        setPermission('unsupported');
        setStatusMessage('This browser does not support desktop push notifications.');
        return false;
      }

      setIsSubscribing(true);
      const nextTopics = customTopics || topics;

      try {
        let currentPermission = Notification.permission;
        if (currentPermission === 'default') {
          currentPermission = await Notification.requestPermission();
        }
        setPermission(currentPermission);

        if (currentPermission !== 'granted') {
          setIsSubscribed(false);
          setPushTransport('off');
          saveStoredPrefs({ enabled: false, topics: nextTopics, watchedPackageIds });
          setStatusMessage(
            currentPermission === 'denied'
              ? 'Browser notifications are blocked for this site. Allow notifications in your browser lock icon / site settings and try again.'
              : 'Notification permission was dismissed.'
          );
          return false;
        }

        // Try registering real Web Push (VAPID) subscription via Service Worker
        let subscribedViaWebPush = false;
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          try {
            const keyRes = await fetch('/api/notifications/vapid-public-key');
            if (keyRes.ok) {
              const { publicKey } = (await keyRes.json()) as { publicKey: string };
              const reg =
                (await navigator.serviceWorker.getRegistration()) ||
                (await navigator.serviceWorker.register('/push-sw.js'));
              await navigator.serviceWorker.ready;

              let pushSub = await reg.pushManager.getSubscription();
              if (!pushSub && publicKey) {
                pushSub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(publicKey),
                });
              }

              if (pushSub) {
                const jsonSub = pushSub.toJSON();
                pushEndpointRef.current = jsonSub.endpoint || pushSub.endpoint;
                const res = await fetch('/api/notifications/subscribe', {
                  method: 'POST',
                  headers: getAuthHeaders(),
                  credentials: 'include',
                  body: JSON.stringify({
                    subscription: jsonSub,
                    topics: nextTopics,
                    watchedPackageIds,
                  }),
                });
                if (res.ok) {
                  subscribedViaWebPush = true;
                }
              }
            }
          } catch {
            // Preview iframes without push permission fall back cleanly to Browser Notifications + live SSE stream
            subscribedViaWebPush = false;
          }
        }

        setTopics(nextTopics);
        setIsSubscribed(true);
        setPushTransport(subscribedViaWebPush ? 'webpush' : 'live-browser');
        saveStoredPrefs({ enabled: true, topics: nextTopics, watchedPackageIds });
        setStatusMessage(
          subscribedViaWebPush
            ? 'Browser push notifications enabled via encrypted Web Push.'
            : 'Real-time browser notifications enabled for open sessions.'
        );
        return true;
      } finally {
        setIsSubscribing(false);
      }
    },
    [topics, watchedPackageIds]
  );

  const disablePushNotifications = useCallback(async () => {
    setIsSubscribing(true);
    try {
      let endpoint = pushEndpointRef.current;
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const pushSub = await reg?.pushManager?.getSubscription();
        if (pushSub) {
          endpoint = pushSub.endpoint;
          await pushSub.unsubscribe();
        }
      }
      if (endpoint) {
        await fetch('/api/notifications/subscribe', {
          method: 'DELETE',
          headers: getAuthHeaders(),
          credentials: 'include',
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
      pushEndpointRef.current = null;
      setIsSubscribed(false);
      setPushTransport('off');
      saveStoredPrefs({ enabled: false, topics, watchedPackageIds });
      setStatusMessage('Browser push notifications paused.');
    } finally {
      setIsSubscribing(false);
    }
  }, [topics, watchedPackageIds]);

  const updateTopics = useCallback(
    async (nextTopics: NotificationTopicPreferences) => {
      setTopics(nextTopics);
      saveStoredPrefs({ enabled: isSubscribed, topics: nextTopics, watchedPackageIds });

      const endpoint = pushEndpointRef.current;
      if (endpoint) {
        await fetch('/api/notifications/preferences', {
          method: 'PATCH',
          headers: getAuthHeaders(),
          credentials: 'include',
          body: JSON.stringify({ endpoint, topics: nextTopics, watchedPackageIds }),
        }).catch(() => {});
      }
    },
    [isSubscribed, watchedPackageIds]
  );

  const toggleWatchPackage = useCallback(
    async (packageId: string): Promise<boolean> => {
      const alreadyWatched = watchedPackageIds.includes(packageId);
      const nextWatched = alreadyWatched
        ? watchedPackageIds.filter((id) => id !== packageId)
        : [...watchedPackageIds, packageId];

      setWatchedPackageIds(nextWatched);
      saveStoredPrefs({ enabled: isSubscribed, topics, watchedPackageIds: nextWatched });

      let enabledNow = isSubscribed;
      if (!alreadyWatched && !isSubscribed) {
        enabledNow = await enablePushNotifications(topics);
      } else if (pushEndpointRef.current) {
        await fetch('/api/notifications/preferences', {
          method: 'PATCH',
          headers: getAuthHeaders(),
          credentials: 'include',
          body: JSON.stringify({
            endpoint: pushEndpointRef.current,
            topics,
            watchedPackageIds: nextWatched,
          }),
        }).catch(() => {});
      }

      return !alreadyWatched && enabledNow;
    },
    [enablePushNotifications, isSubscribed, topics, watchedPackageIds]
  );

  const sendTestNotification = useCallback(async (): Promise<AppNotificationItem | null> => {
    setStatusMessage(null);
    if (!isSubscribed && permission !== 'granted') {
      const ok = await enablePushNotifications();
      if (!ok) return null;
    }

    try {
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ endpoint: pushEndpointRef.current }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data?.error || 'Could not dispatch test notification.');
        return null;
      }

      const item = data.notification as AppNotificationItem;
      setNotifications((prev) => [item, ...prev.filter((p) => p.id !== item.id)].slice(0, 60));
      setActiveToast(item);

      // Show native browser/SW notification immediately if push stats didn't already trigger Web Push
      if (Notification.permission === 'granted') {
        await triggerBrowserNotification(item);
      }

      setStatusMessage('Test push notification delivered.');
      return item;
    } catch {
      setStatusMessage('Network error sending test notification.');
      return null;
    }
  }, [enablePushNotifications, isSubscribed, permission, triggerBrowserNotification]);

  const broadcastAdminNotification = useCallback(
    async (
      payload: BroadcastNotificationPayload
    ): Promise<{ notification: AppNotificationItem; delivered: number }> => {
      const res = await fetch('/api/notifications/broadcast', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to broadcast push alert.');
      }
      const item = data.notification as AppNotificationItem;
      setNotifications((prev) => [item, ...prev.filter((p) => p.id !== item.id)].slice(0, 60));
      return {
        notification: item,
        delivered: Number(data?.pushStats?.delivered || 0),
      };
    },
    []
  );

  const markAllRead = useCallback(() => {
    const next = new Set(seenIds);
    for (const item of notifications) {
      next.add(item.id);
    }
    setSeenIds(next);
    saveSeenIds(next);
  }, [notifications, seenIds]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !seenIds.has(n.id)).length,
    [notifications, seenIds]
  );

  const openDrawer = useCallback(() => {
    setIsDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    markAllRead();
  }, [markAllRead]);

  const dismissToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const clearStatusMessage = useCallback(() => {
    setStatusMessage(null);
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      permission,
      isSubscribed,
      pushTransport,
      isSubscribing,
      topics,
      watchedPackageIds,
      notifications,
      unreadCount,
      activeToast,
      isDrawerOpen,
      streamConnected,
      statusMessage,
      enablePushNotifications,
      disablePushNotifications,
      updateTopics,
      toggleWatchPackage,
      sendTestNotification,
      broadcastAdminNotification,
      markAllRead,
      dismissToast,
      openDrawer,
      closeDrawer,
      clearStatusMessage,
      onSelectNotificationTarget: selectHandlerRef.current,
      setOnSelectNotificationTarget,
    }),
    [
      activeToast,
      broadcastAdminNotification,
      clearStatusMessage,
      closeDrawer,
      disablePushNotifications,
      dismissToast,
      enablePushNotifications,
      isDrawerOpen,
      isSubscribed,
      isSubscribing,
      markAllRead,
      notifications,
      openDrawer,
      permission,
      pushTransport,
      sendTestNotification,
      setOnSelectNotificationTarget,
      statusMessage,
      streamConnected,
      toggleWatchPackage,
      topics,
      unreadCount,
      updateTopics,
      watchedPackageIds,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
