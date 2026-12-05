import React from 'react';
import { ArrowRight, Repeat, Truck } from 'lucide-react';
import { formatInr } from '../api/client';
import type { DashboardPayload } from '../types/chakra';
import { StatusBadge } from './StatusBadge';

export const VehicleStatusCard: React.FC<{
  vehicleStatus: DashboardPayload['vehicle_status'];
}> = ({ vehicleStatus }) => {
  if (!vehicleStatus) {
    return (
      <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#26332D]">
          <Truck className="w-4 h-4 text-[#176B40]" />
          <span>Assigned Vehicle Status</span>
        </div>
        <div className="mt-4 rounded-lg border border-dashed border-[#CBD5CC] bg-[#F5F7F4] p-6 text-center">
          <p className="text-sm font-medium text-[#26332D]">No vehicle dispatched yet</p>
          <p className="text-xs text-[#647067] mt-1">
            Click <strong>RUN CHAKRA OPTIMISATION</strong> to score the fleet, assign{' '}
            <span className="font-medium text-[#26332D]">TN 37 AB 4821</span>, and match return cargo.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[#647067]">Assigned Vehicle</p>
          <h2 className="text-base font-bold text-[#103D2B] mt-0.5 flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#176B40]" />
            <span>{vehicleStatus.registration}</span>
          </h2>
          <p className="text-xs text-[#647067]">
            {vehicleStatus.vehicle_type} · {vehicleStatus.transporter}
          </p>
        </div>
        <StatusBadge status={vehicleStatus.status} />
      </div>

      {/* Capacity Utilisation Bar */}
      <div className="bg-[#F5F7F4] rounded-lg p-3 border border-[#E2E8E2]">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-[#647067] font-medium">Outbound Cargo Load</span>
          <span className="font-semibold text-[#26332D] tabular-nums">
            {vehicleStatus.assigned_cargo_kg} / {vehicleStatus.capacity_kg.toLocaleString('en-IN')} kg (
            <span className="text-[#176B40]">{vehicleStatus.utilisation_pct}%</span>)
          </span>
        </div>
        <div className="h-2.5 w-full bg-[#E2E8E2] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#176B40] rounded-full transition-all duration-300"
            style={{ width: `${Math.min(100, vehicleStatus.utilisation_pct)}%` }}
          />
        </div>
      </div>

      {/* Key Attributes Grid */}
      <dl className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="p-2.5 rounded-lg border border-[#E2E8E2]">
          <dt className="text-[#647067]">Vehicle Capacity</dt>
          <dd className="font-semibold text-[#26332D] mt-0.5 tabular-nums">
            {vehicleStatus.capacity_kg.toLocaleString('en-IN')} kg
          </dd>
        </div>
        <div className="p-2.5 rounded-lg border border-[#E2E8E2]">
          <dt className="text-[#647067]">Transporter Gross</dt>
          <dd className="font-semibold text-[#176B40] mt-0.5 tabular-nums">
            {formatInr(vehicleStatus.transporter_gross_earnings)}
          </dd>
        </div>
      </dl>

      {/* Return Cargo */}
      <div className="rounded-lg border border-[#BBE2C0] bg-[#DDF2DF]/45 p-3 text-xs">
        <div className="flex items-center justify-between gap-2 font-semibold text-[#103D2B]">
          <span className="inline-flex items-center gap-1.5">
            <Repeat className="w-3.5 h-3.5 text-[#176B40]" />
            Return Cargo ({vehicleStatus.return_utilisation_pct}% leg util)
          </span>
          <span className="tabular-nums">{vehicleStatus.return_cargo_kg} kg</span>
        </div>
        <p className="mt-1 text-[#26332D]">{vehicleStatus.return_cargo}</p>
      </div>

      {/* Route Info */}
      <div className="text-xs space-y-1.5 pt-1 border-t border-[#EEF2EE]">
        <div className="flex items-start gap-1.5">
          <span className="font-semibold text-[#176B40] shrink-0">Outbound ({vehicleStatus.outbound_km} km):</span>
          <span className="text-[#26332D] flex flex-wrap items-center gap-1">
            {vehicleStatus.outbound_route.map((wp, i) => (
              <React.Fragment key={`${wp}-${i}`}>
                {i > 0 && <ArrowRight className="w-3 h-3 text-[#647067]" />}
                <span>{wp}</span>
              </React.Fragment>
            ))}
          </span>
        </div>
        {vehicleStatus.return_route.length > 0 && (
          <div className="flex items-start gap-1.5">
            <span className="font-semibold text-[#86B027] shrink-0">Return ({vehicleStatus.return_km} km):</span>
            <span className="text-[#26332D] flex flex-wrap items-center gap-1">
              {vehicleStatus.return_route.map((wp, i) => (
                <React.Fragment key={`${wp}-${i}`}>
                  {i > 0 && <ArrowRight className="w-3 h-3 text-[#647067]" />}
                  <span>{wp}</span>
                </React.Fragment>
              ))}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
