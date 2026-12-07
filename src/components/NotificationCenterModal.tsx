import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Compass,
  Send,
  Sparkles,
  Tag,
  TrendingDown,
  X,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { AppNotificationItem, NotificationCategory } from '../types/tour';

interface NotificationCenterModalProps {
  onSelectPackageId?: (packageId: string) => void;
}

const CATEGORY_META: Record<
  NotificationCategory,
  {
    label: string;
    badgeClass: string;
    icon: React.ReactNode;
  }
> = {
  price_drop: {
    label: 'Price Drop',
    badgeClass:
      'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    icon: <TrendingDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
  },
  package_status: {
    label: 'Package Status',
    badgeClass:
      'bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    icon: <Compass className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
  },
  special_offer: {
    label: 'Special Offer',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    icon: <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
  },
};

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(isoDate).toLocaleDateString();
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  onSelectPackageId,
}) => {
  const {
    permission,
    isSubscribed,
    isSubscribing,
    topics,
    notifications,
    activeToast,
    isDrawerOpen,
    statusMessage,
    enablePushNotifications,
    disablePushNotifications,
    updateTopics,
    sendTestNotification,
    markAllRead,
    dismissToast,
    closeDrawer,
    clearStatusMessage,
  } = useNotifications();

  const [filterCategory, setFilterCategory] = useState<'all' | NotificationCategory>('all');
  const [testing, setTesting] = useState(false);

  const handleNotificationAction = (item: AppNotificationItem) => {
    dismissToast();
    if (isDrawerOpen) {
      closeDrawer();
    }
    if (item.packageId && onSelectPackageId) {
      onSelectPackageId(item.packageId);
      return;
    }
    const el = document.getElementById('packages');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSendTest = async () => {
    setTesting(true);
    try {
      await sendTestNotification();
    } finally {
      setTesting(false);
    }
  };

  const filteredNotifications =
    filterCategory === 'all'
      ? notifications
      : notifications.filter((n) => n.category === filterCategory);

  return (
    <>
      {/* Live Non-Intrusive Real-Time Toast Banner */}
      {activeToast && !isDrawerOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-24 right-4 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/40 shadow-2xl p-4 text-left"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                {CATEGORY_META[activeToast.category].icon}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                  CATEGORY_META[activeToast.category].badgeClass
                }`}
              >
                {CATEGORY_META[activeToast.category].label}
              </span>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <h4 className="mt-2 text-sm font-bold text-slate-900 dark:text-white leading-snug">
            {activeToast.title}
          </h4>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
            {activeToast.body}
          </p>
          <div className="mt-3 flex items-center justify-between gap-2">
            {activeToast.newPriceLabel ? (
              <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {activeToast.oldPriceLabel && (
                  <span className="line-through text-slate-400 mr-1.5 font-normal">
                    {activeToast.oldPriceLabel}
                  </span>
                )}
                {activeToast.newPriceLabel}
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">Live SafariQuest Update</span>
            )}
            <button
              type="button"
              onClick={() => handleNotificationAction(activeToast)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <span>View Package</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Notification Center Modal */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 my-8">
            {/* Header */}
            <div className="bg-slate-900 dark:bg-slate-950 text-white px-6 py-5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold tracking-tight">
                    SafariQuest Push Alerts & Live Updates
                  </h3>
                  <p className="text-xs text-slate-300">
                    Real-time browser alerts for tour status, price drops & seasonal offers
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close notifications modal"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Browser Push Subscription Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      {isSubscribed && permission === 'granted' ? (
                        <>
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                          <span>Browser Push Notifications Active</span>
                        </>
                      ) : permission === 'denied' ? (
                        <>
                          <BellOff className="w-4 h-4 text-rose-500" />
                          <span>Notifications Blocked in Browser</span>
                        </>
                      ) : (
                        <>
                          <Bell className="w-4 h-4 text-amber-500" />
                          <span>Enable Real-Time Browser Push Alerts</span>
                        </>
                      )}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {permission === 'denied'
                        ? 'Click the lock/settings icon in your browser address bar to allow Notifications for this site.'
                        : isSubscribed && permission === 'granted'
                        ? 'You receive instant native alerts whenever tour prices drop or new offers launch.'
                        : 'Get instant desktop and mobile alerts even when browsing other tabs.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {isSubscribed && permission === 'granted' ? (
                      <>
                        <button
                          type="button"
                          disabled={testing || isSubscribing}
                          onClick={handleSendTest}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{testing ? 'Sending...' : 'Send Test Push'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSubscribing}
                          onClick={() => void disablePushNotifications()}
                          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                        >
                          Pause
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isSubscribing || permission === 'unsupported'}
                        onClick={() => void enablePushNotifications()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Bell className="w-4 h-4" />
                        <span>{isSubscribing ? 'Enabling...' : 'Allow Browser Notifications'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {statusMessage && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <span className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{statusMessage}</span>
                    </span>
                    <button
                      type="button"
                      onClick={clearStatusMessage}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Alert Category Preferences */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                    Alert Topics
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        key: 'priceDrops' as const,
                        label: 'Price Drops',
                        icon: <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />,
                      },
                      {
                        key: 'packageStatus' as const,
                        label: 'Package Status',
                        icon: <Compass className="w-3.5 h-3.5 text-sky-600" />,
                      },
                      {
                        key: 'specialOffers' as const,
                        label: 'Special Offers',
                        icon: <Tag className="w-3.5 h-3.5 text-amber-600" />,
                      },
                    ].map((opt) => {
                      const active = topics[opt.key];
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            void updateTopics({ ...topics, [opt.key]: !active })
                          }
                          className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            {opt.icon}
                            <span>{opt.label}</span>
                          </span>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Filter & Mark Read Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'all', label: 'All Updates' },
                      { key: 'price_drop', label: 'Price Drops' },
                      { key: 'package_status', label: 'Package Status' },
                      { key: 'special_offer', label: 'Special Offers' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilterCategory(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        filterCategory === tab.key
                          ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              {/* Notifications Feed */}
              <div className="space-y-3">
                {filteredNotifications.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                    No alerts in this category yet. Live tour price drops and special offers appear here automatically.
                  </div>
                ) : (
                  filteredNotifications.map((item) => {
                    const meta = CATEGORY_META[item.category];
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${meta.badgeClass}`}
                            >
                              {meta.icon}
                              <span>{meta.label}</span>
                            </span>
                            {item.badge && (
                              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>

                        <h5 className="mt-2 text-sm font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </h5>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.body}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {item.oldPriceLabel && (
                              <span className="line-through text-slate-400 font-normal mr-2">
                                {item.oldPriceLabel}
                              </span>
                            )}
                            {item.newPriceLabel && <span>{item.newPriceLabel}</span>}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleNotificationAction(item)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-700 hover:text-white dark:hover:bg-emerald-600 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <span>View Package</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
