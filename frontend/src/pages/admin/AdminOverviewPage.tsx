import React from 'react';
import { IndianRupee, PackageCheck, Repeat, Truck } from 'lucide-react';
import { formatInr } from '../../api/client';
import type { DashboardPayload, OptimisationStepItem } from '../../types/chakra';
import { KpiCard } from '../../components/KpiCard';
import { RoundTripMap } from '../../components/RoundTripMap';
import { OptimisationPanel } from '../../components/OptimisationPanel';
import { PoolingTable } from '../../components/PoolingTable';
import { VehicleStatusCard } from '../../components/VehicleStatusCard';
import { SavingsComparisonCard } from '../../components/SavingsComparisonCard';

interface AdminOverviewProps {
  dashboard: DashboardPayload;
  runningOpt: boolean;
  activeStepIndex: number;
  stepsResult: OptimisationStepItem[];
  lastRecovery: Record<string, any> | null;
  onRunOptimisation: () => void;
  onRequestCancellation: () => void;
}

export const AdminOverviewPage: React.FC<AdminOverviewProps> = ({
  dashboard,
  runningOpt,
  activeStepIndex,
  stepsResult,
  lastRecovery,
  onRunOptimisation,
  onRequestCancellation,
}) => {
  const { kpis } = dashboard;

  return (
    <div className="space-y-5">
      {/* TOP: Four KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Pooled Cargo"
          value={`${kpis.pooled_cargo_kg.toLocaleString('en-IN')} kg`}
          subtitle={
            kpis.pending_cargo_kg > 0
              ? `${kpis.pending_cargo_kg.toLocaleString('en-IN')} kg awaiting optimisation`
              : `${dashboard.pooling_rows.length} farmer shipments combined`
          }
          icon={PackageCheck}
          highlight={kpis.pooled_cargo_kg > 0}
          badgeText={kpis.pooled_cargo_kg > 0 ? 'Outbound Pooled' : 'Ready'}
        />
        <KpiCard
          title="Vehicle Utilisation"
          value={`${kpis.vehicle_utilisation_pct}%`}
          subtitle={
            dashboard.vehicle_status
              ? `${dashboard.vehicle_status.registration} · ${dashboard.vehicle_status.capacity_kg.toLocaleString('en-IN')} kg`
              : 'No active dispatch assigned'
          }
          icon={Truck}
          highlight={kpis.vehicle_utilisation_pct >= 60}
          badgeText={dashboard.vehicle_status ? 'Outbound Leg' : undefined}
        />
        <KpiCard
          title="Return Cargo"
          value={`${kpis.return_cargo_kg.toLocaleString('en-IN')} kg`}
          subtitle={
            kpis.empty_km_avoided > 0
              ? `${kpis.empty_km_avoided} empty km avoided on return`
              : 'GreenGrow Agro 500 kg pending'
          }
          icon={Repeat}
          highlight={kpis.return_cargo_kg > 0}
          badgeText={kpis.return_cargo_kg > 0 ? 'Matched Backhaul' : 'Pending'}
        />
        <KpiCard
          title="Farmer Savings"
          value={formatInr(kpis.farmer_savings)}
          subtitle={
            kpis.traditional_total > 0
              ? `${kpis.savings_pct}% lower than ${formatInr(kpis.traditional_total)} solo`
              : 'Calculated upon pooling'
          }
          icon={IndianRupee}
          highlight={kpis.farmer_savings > 0}
          badgeText={kpis.savings_pct > 0 ? `-${kpis.savings_pct}% Cost` : undefined}
        />
      </div>

      {/* MIDDLE: Large Round-Trip Map (Left) + CHAKRA Optimisation Panel (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7">
          <RoundTripMap mapData={dashboard.map_data} heightClass="h-[440px]" />
        </div>
        <div className="xl:col-span-5">
          <OptimisationPanel
            dashboard={dashboard}
            running={runningOpt}
            activeStepIndex={activeStepIndex}
            stepsResult={stepsResult}
            lastRecovery={lastRecovery}
            onRunOptimisation={onRunOptimisation}
            onRequestCancellation={onRequestCancellation}
          />
        </div>
      </div>

      {/* BOTTOM: Shipment Pooling Table (Left) + Vehicle Status & Savings Comparison (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          <PoolingTable rows={dashboard.pooling_rows} totals={dashboard.pooling_totals} />
        </div>
        <div className="xl:col-span-5 space-y-5">
          <VehicleStatusCard vehicleStatus={dashboard.vehicle_status} />
          <SavingsComparisonCard
            comparison={dashboard.savings_comparison}
            disclaimer={dashboard.pricing_disclaimer}
          />
        </div>
      </div>
    </div>
  );
};
