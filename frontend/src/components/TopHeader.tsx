import React, { useState } from 'react';
import { Bell, Menu, RotateCcw, User } from 'lucide-react';
import type { NotificationItem, PortalKey } from '../types/chakra';

interface TopHeaderProps {
  title: string;
  subtitle: string;
  activePortal: PortalKey;
  profileLabel: string;
  notifications: NotificationItem[];
  unreadCount: number;
  onOpenMobileMenu: () => void;
  onMarkNotificationsRead: () => void;
  onResetDemo?: () => void;
  resetBusy?: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  title,
  subtitle,
  profileLabel,
  notifications,
  unreadCount,
  onOpenMobileMenu,
  onMarkNotificationsRead,
  onResetDemo,
  resetBusy = false,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);

  const toggleNotifs = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && unreadCount > 0) {
      onMarkNotificationsRead();
    }
  };

  return (
    <header className="bg-white border-b border-[#E2E8E2] px-4 sm:px-6 py-3.5 sticky top-0 z-30">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-lg border border-[#E2E8E2] text-[#26332D] hover:bg-[#F5F7F4]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#26332D] tracking-tight truncate">{title}</h1>
            <p className="text-xs sm:text-sm text-[#647067] truncate">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              disabled={resetBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8E2] bg-white hover:bg-[#F5F7F4] text-xs font-semibold text-[#26332D] disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-[#176B40] ${resetBusy ? 'animate-spin' : ''}`} />
              <span>RESET DEMO</span>
            </button>
          )}

          {/* Notification bell + dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={toggleNotifs}
              aria-expanded={notifOpen}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative p-2 rounded-lg border border-[#E2E8E2] bg-white hover:bg-[#F5F7F4] text-[#26332D]"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#176B40] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                role="region"
                aria-label="Recent notifications"
                className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E2E8E2] rounded-lg shadow-lg z-40 overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-[#E2E8E2] bg-[#F5F7F4] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#26332D]">System Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs font-medium text-[#176B40] hover:underline"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F0F4F0]">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-[#647067]">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <div key={n.id} className="p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#26332D]">{n.title}</span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              n.severity === 'error'
                                ? 'bg-[#DC5555]'
                                : n.severity === 'warning'
                                ? 'bg-[#E9A23B]'
                                : 'bg-[#258A4B]'
                            }`}
                          />
                        </div>
                        <p className="text-[#647067] mt-1 leading-relaxed">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Profile badge */}
          <div className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-[#E2E8E2] bg-[#F5F7F4]">
            <div className="w-6 h-6 rounded-full bg-[#103D2B] text-white flex items-center justify-center">
              <User className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-semibold text-[#26332D]">{profileLabel}</span>
          </div>
        </div>
      </div>
    </header>
  );
};
