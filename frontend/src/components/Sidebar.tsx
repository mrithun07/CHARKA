import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  IndianRupee,
  LayoutDashboard,
  MapPin,
  Package,
  PlusCircle,
  Repeat,
  Settings,
  ShieldCheck,
  Sprout,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { PortalKey } from '../types/chakra';

interface NavEntry {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const PORTAL_MENUS: Record<PortalKey, NavEntry[]> = {
  admin: [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/admin/shipments', label: 'Shipments', icon: Package },
    { to: '/admin/vehicles', label: 'Vehicles', icon: Truck },
    { to: '/admin/return-cargo', label: 'Return Cargo', icon: Repeat },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ],
  farmer: [
    { to: '/farmer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/farmer/book', label: 'Book Shipment', icon: PlusCircle },
    { to: '/farmer/shipments', label: 'My Shipments', icon: Package },
    { to: '/farmer/track', label: 'Track Shipment', icon: MapPin },
    { to: '/farmer/savings', label: 'Savings', icon: IndianRupee },
    { to: '/farmer/profile', label: 'Profile', icon: UserCheck },
  ],
  transporter: [
    { to: '/transporter', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/transporter/vehicles', label: 'My Vehicles', icon: Truck },
    { to: '/transporter/loads', label: 'Available Loads', icon: Package },
    { to: '/transporter/trips', label: 'Assigned Trips', icon: ClipboardCheck },
    { to: '/transporter/return-cargo', label: 'Return Cargo', icon: Repeat },
    { to: '/transporter/earnings', label: 'Earnings', icon: Wallet },
    { to: '/transporter/profile', label: 'Profile', icon: UserCheck },
  ],
  business: [
    { to: '/business', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/business/book', label: 'Book Return Cargo', icon: PlusCircle },
    { to: '/business/vehicles', label: 'Available Vehicles', icon: Truck },
    { to: '/business/bookings', label: 'My Bookings', icon: ClipboardCheck },
    { to: '/business/track', label: 'Track Delivery', icon: MapPin },
    { to: '/business/billing', label: 'Billing', icon: IndianRupee },
  ],
};

const PORTAL_SWITCH_OPTIONS: Array<{ key: PortalKey; label: string; to: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'admin', label: 'Admin', to: '/admin', icon: ShieldCheck },
  { key: 'farmer', label: 'Farmer', to: '/farmer', icon: Sprout },
  { key: 'transporter', label: 'Transporter', to: '/transporter', icon: Truck },
  { key: 'business', label: 'Business', to: '/business', icon: Building2 },
];

interface SidebarProps {
  activePortal: PortalKey;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePortal, mobileOpen, onCloseMobile }) => {
  const navigate = useNavigate();
  const items = PORTAL_MENUS[activePortal];

  const handlePortalSwitch = (to: string) => {
    navigate(to);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#103D2B] text-white select-none">
      {/* Brand header */}
      <div className="px-4 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#DDF2DF] text-[#103D2B] flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="8.5" />
              <circle cx="12" cy="12" r="2.5" fill="currentColor" />
              <path d="M12 3.5v6M12 14.5v6M3.5 12h6M14.5 12h6" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <p className="text-base font-bold tracking-wide leading-tight text-white">CHAKRA</p>
            <p className="text-[11px] leading-snug text-[#B8D7BE] mt-0.5">
              Intelligent Rural Freight Coordination
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1 rounded text-[#B8D7BE] hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Portal switcher */}
      <div className="px-3 pt-3.5 pb-2">
        <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8FB99A] mb-2">
          Active Portal
        </p>
        <div className="grid grid-cols-2 gap-1.5 bg-black/20 p-1 rounded-lg">
          {PORTAL_SWITCH_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isCurrent = activePortal === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handlePortalSwitch(opt.to)}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  isCurrent
                    ? 'bg-[#258A4B] text-white'
                    : 'text-[#C6E0CB] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label={`${activePortal} portal navigation`} className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8FB99A] mb-1.5">
          {activePortal === 'admin'
            ? 'Command Navigation'
            : `${activePortal.charAt(0).toUpperCase() + activePortal.slice(1)} Workspace`}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[#DDF2DF] text-[#103D2B] font-semibold'
                    : 'text-[#D3E8D7] hover:bg-white/10 hover:text-white font-medium'
                }`
              }
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Footer tagline */}
      <div className="px-4 py-3.5 border-t border-white/10 text-[11px] text-[#A8CCB0] leading-relaxed">
        <p className="font-medium text-[#DDF2DF]">Tech4Bharat 2026 · PS 5.3</p>
        <p className="mt-0.5">Every trip should earn. Every kilometre should count.</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 min-h-screen sticky top-0 h-screen border-r border-[#0B2D1F]">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={onCloseMobile} aria-hidden="true" />
          <aside className="relative w-64 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
