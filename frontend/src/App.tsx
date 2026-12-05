import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { API_BASE, chakraApi } from './api/client';
import type { DashboardPayload, OptimisationStepItem, PortalKey } from './types/chakra';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import {
  AdminAnalyticsPage,
  AdminReturnCargoPage,
  AdminSettingsPage,
  AdminShipmentsPage,
  AdminUsersPage,
  AdminVehiclesPage,
} from './pages/admin/AdminSubPages';
import { FarmerPortal } from './pages/farmer/FarmerPortal';
import { TransporterPortal } from './pages/transporter/TransporterPortal';
import { BusinessPortal } from './pages/business/BusinessPortal';

const HEADER_META: Record<PortalKey, { title: string; subtitle: string; profile: string }> = {
  admin: {
    title: 'Logistics Command Centre',
    subtitle: 'Real-time freight coordination for farmers, transporters and rural businesses',
    profile: 'Arjun Nair · Admin',
  },
  farmer: {
    title: 'Farmer Freight Portal',
    subtitle: 'Book shared trips, compare transparent rates and track mandi deliveries',
    profile: 'Farmer Workspace',
  },
  transporter: {
    title: 'Transporter Fleet Portal',
    subtitle: 'Manage vehicles, accept pooled outbound loads and capture return cargo',
    profile: 'Transporter Workspace',
  },
  business: {
    title: 'Rural Business Portal',
    subtitle: 'Schedule inbound supplies on returning vehicles at lower freight rates',
    profile: 'Business Workspace',
  },
};

function detectPortal(pathname: string): PortalKey {
  if (pathname.startsWith('/farmer')) return 'farmer';
  if (pathname.startsWith('/transporter')) return 'transporter';
  if (pathname.startsWith('/business')) return 'business';
  return 'admin';
}

const ChakraShell: React.FC = () => {
  const location = useLocation();
  const activePortal = detectPortal(location.pathname);
  const meta = HEADER_META[activePortal];

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [runningOpt, setRunningOpt] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [stepsResult, setStepsResult] = useState<OptimisationStepItem[]>([]);
  const [lastRecovery, setLastRecovery] = useState<Record<string, any> | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (kind: ToastMessage['kind'], title: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6500);
    },
    [],
  );

  const fetchDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await chakraApi.getDashboard();
      setDashboard(data);
      setLoadError('');
      if (data.latest_optimisation?.run_type === 'optimisation' && data.latest_optimisation.steps.length > 0) {
        setStepsResult(data.latest_optimisation.steps);
      } else if (!data.active_trip) {
        setStepsResult([]);
      }
    } catch (err: any) {
      setLoadError(
        err.message ||
          'Unable to reach the CHAKRA backend API. Verify the backend service is running and VITE_API_BASE_URL / CORS are configured.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleRunOptimisation = async () => {
    setRunningOpt(true);
    setActiveStepIndex(0);
    setLastRecovery(null);

    const apiPromise = chakraApi.runOptimisation();
    // Advance visual 8-step sequence smoothly while waiting for OR-Tools & OSRM backend
    for (let i = 0; i < 8; i++) {
      setActiveStepIndex(i);
      await new Promise((res) => setTimeout(res, 175));
    }

    try {
      const res = await apiPromise;
      setStepsResult(res.steps);
      setDashboard(res.dashboard);
      notify(
        'success',
        'CHAKRA Optimisation Complete',
        `Pooled ${res.summary.pooled_cargo_kg} kg outbound (${res.summary.vehicle_utilisation_pct}% util) + ${res.summary.return_cargo_kg} kg return cargo.`,
      );
    } catch (err: any) {
      notify('error', 'Optimisation failed', err.message);
    } finally {
      setRunningOpt(false);
    }
  };

  const handleConfirmCancellation = async () => {
    setCancelBusy(true);
    try {
      const res = await chakraApi.simulateCancellation({
        trip_id: dashboard?.active_trip?.id,
        reason: 'Simulated vehicle breakdown during dispatch',
      });
      setDashboard(res.dashboard);
      setLastRecovery(res.recovery);
      setCancelDialogOpen(false);
      if (res.recovery.recovered) {
        notify(
          'warning',
          `Recovered via ${res.recovery.replacement_vehicle}`,
          `${res.recovery.reassigned_shipments} farmer shipments and ${res.recovery.return_kg} kg return cargo reassigned.`,
        );
      } else {
        notify('error', 'Cancellation Recovery Failed', res.recovery.failure_reason);
      }
    } catch (err: any) {
      notify('error', 'Cancellation error', err.message);
    } finally {
      setCancelBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setResetBusy(true);
    try {
      const res = await chakraApi.resetDemo();
      setDashboard(res.dashboard);
      setStepsResult([]);
      setLastRecovery(null);
      setActiveStepIndex(0);
      notify('info', 'Demonstration Reset', 'Seeded Ravi (300 kg), Selvam (250 kg), Muthu (200 kg), TN 37 AB 4821 & GreenGrow Agro (500 kg).');
    } catch (err: any) {
      notify('error', 'Reset failed', err.message);
    } finally {
      setResetBusy(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    await chakraApi.markNotificationsRead().catch(() => {});
    setDashboard((prev) =>
      prev
        ? {
            ...prev,
            notifications: {
              ...prev.notifications,
              unread_count: 0,
              items: prev.notifications.items.map((n) => ({ ...n, is_read: true })),
            },
          }
        : prev,
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F4] text-[#26332D] p-6">
        <div className="bg-white border border-[#E2E8E2] rounded-lg px-6 py-5 shadow-card text-center">
          <p className="text-sm font-semibold text-[#103D2B]">Loading CHAKRA Coordination Platform…</p>
          <p className="text-xs text-[#647067] mt-1">Connecting to CHAKRA backend API</p>
        </div>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F4] p-6">
        <div className="max-w-lg w-full bg-white border border-[#DC5555] rounded-lg p-5 shadow-card space-y-3">
          <h1 className="text-base font-bold text-[#DC5555]">Backend Connection Required</h1>
          <p className="text-xs text-[#26332D] leading-relaxed">{loadError}</p>
          <p className="text-[11px] font-mono bg-[#F5F7F4] border border-[#E2E8E2] rounded px-2.5 py-1.5 text-[#647067]">
            API Target: {API_BASE}
          </p>
          <button
            type="button"
            onClick={() => fetchDashboard(true)}
            className="px-4 py-2 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-xs font-semibold"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F5F7F4] text-[#26332D]">
      <Sidebar
        activePortal={activePortal}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          title={meta.title}
          subtitle={meta.subtitle}
          activePortal={activePortal}
          profileLabel={meta.profile}
          notifications={dashboard.notifications.items}
          unreadCount={dashboard.notifications.unread_count}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onMarkNotificationsRead={handleMarkNotificationsRead}
          onResetDemo={handleResetDemo}
          resetBusy={resetBusy}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Routes>
            <Route path="/" element={<Navigate to="/admin" replace />} />

            {/* Admin Portal */}
            <Route
              path="/admin"
              element={
                <AdminOverviewPage
                  dashboard={dashboard}
                  runningOpt={runningOpt}
                  activeStepIndex={activeStepIndex}
                  stepsResult={stepsResult}
                  lastRecovery={lastRecovery}
                  onRunOptimisation={handleRunOptimisation}
                  onRequestCancellation={() => setCancelDialogOpen(true)}
                />
              }
            />
            <Route
              path="/admin/shipments"
              element={<AdminShipmentsPage dashboard={dashboard} onRefresh={fetchDashboard} />}
            />
            <Route
              path="/admin/vehicles"
              element={
                <AdminVehiclesPage dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route path="/admin/return-cargo" element={<AdminReturnCargoPage />} />
            <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage notify={notify} />} />

            {/* Farmer Portal */}
            <Route
              path="/farmer"
              element={
                <FarmerPortal section="overview" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route
              path="/farmer/book"
              element={
                <FarmerPortal section="book" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route
              path="/farmer/shipments"
              element={
                <FarmerPortal section="shipments" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route
              path="/farmer/track"
              element={
                <FarmerPortal section="track" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route
              path="/farmer/savings"
              element={
                <FarmerPortal section="savings" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />
            <Route
              path="/farmer/profile"
              element={
                <FarmerPortal section="profile" dashboard={dashboard} onRefresh={fetchDashboard} notify={notify} />
              }
            />

            {/* Transporter Portal */}
            <Route
              path="/transporter"
              element={
                <TransporterPortal
                  section="overview"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/vehicles"
              element={
                <TransporterPortal
                  section="vehicles"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/loads"
              element={
                <TransporterPortal
                  section="loads"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/trips"
              element={
                <TransporterPortal
                  section="trips"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/return-cargo"
              element={
                <TransporterPortal
                  section="return-cargo"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/earnings"
              element={
                <TransporterPortal
                  section="earnings"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/transporter/profile"
              element={
                <TransporterPortal
                  section="profile"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />

            {/* Rural Business Portal */}
            <Route
              path="/business"
              element={
                <BusinessPortal
                  section="overview"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/business/book"
              element={
                <BusinessPortal
                  section="book"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/business/vehicles"
              element={
                <BusinessPortal
                  section="vehicles"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/business/bookings"
              element={
                <BusinessPortal
                  section="bookings"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/business/track"
              element={
                <BusinessPortal
                  section="track"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />
            <Route
              path="/business/billing"
              element={
                <BusinessPortal
                  section="billing"
                  dashboard={dashboard}
                  onRefresh={fetchDashboard}
                  notify={notify}
                />
              }
            />

            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Simulate Vehicle Cancellation?"
        description={`This will mark ${
          dashboard.vehicle_status?.registration || 'the active vehicle'
        } unavailable and run CHAKRA cancellation recovery to reassign all affected farmer shipments and return cargo.`}
        confirmLabel="Cancel Vehicle & Recover"
        cancelLabel="Keep Dispatch"
        busy={cancelBusy}
        onConfirm={handleConfirmCancellation}
        onCancel={() => setCancelDialogOpen(false)}
      />

      <ToastRegion
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ChakraShell />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
