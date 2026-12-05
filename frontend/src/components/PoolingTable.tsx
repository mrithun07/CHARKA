import React from 'react';
import { Layers } from 'lucide-react';
import { formatInr } from '../api/client';
import type { DashboardPayload } from '../types/chakra';
import { StatusBadge } from './StatusBadge';

interface PoolingTableProps {
  rows: DashboardPayload['pooling_rows'];
  totals: DashboardPayload['pooling_totals'];
}

export const PoolingTable: React.FC<PoolingTableProps> = ({ rows, totals }) => {
  return (
    <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between gap-2">
        <div>
          <h2 id="pooling-table-title" className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#176B40]" />
            <span>Shipment Pooling Breakdown</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            Proportional cost allocation: Outbound Trip Cost × (Farmer Weight / Pooled Load)
          </p>
        </div>
        <span className="text-xs font-medium text-[#647067] tabular-nums">{rows.length} farmer loads</span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="pooling-table-title"
        className="chakra-table-region flex-1"
      >
        <table className="w-full text-sm text-left border-collapse">
          <thead className="bg-[#F5F7F4] text-[#647067] text-xs uppercase tracking-wider border-b border-[#E2E8E2]">
            <tr>
              <th scope="col" className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                Farmer
              </th>
              <th scope="col" className="py-2.5 px-3 font-semibold whitespace-nowrap">
                Produce
              </th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                Quantity
              </th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                Share in Load
              </th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                CHAKRA Cost
              </th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                Est. Traditional
              </th>
              <th scope="col" className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EE]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-sm text-[#647067]">
                  No farmer shipments in queue.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#F5F7F4]/60">
                  <td className="py-2.5 px-3.5 font-medium text-[#26332D] whitespace-nowrap">
                    <div>{r.farmer_name}</div>
                    <div className="text-[11px] font-normal text-[#647067]">{r.pickup_location}</div>
                  </td>
                  <td className="py-2.5 px-3 text-[#26332D] whitespace-nowrap">{r.crop_type}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-medium text-[#26332D] whitespace-nowrap">
                    {r.quantity_kg} kg
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-[#647067] whitespace-nowrap">
                    {r.share_pct > 0 ? `${r.share_pct.toFixed(1)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#176B40] whitespace-nowrap">
                    {r.chakra_cost > 0 ? formatInr(r.chakra_cost) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-[#647067] whitespace-nowrap">
                    {formatInr(r.traditional_cost)}
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-[#F5F7F4] border-t-2 border-[#E2E8E2] font-semibold text-[#26332D]">
              <tr>
                <td className="py-2.5 px-3.5">Total</td>
                <td className="py-2.5 px-3 text-xs text-[#647067]">{rows.length} pooled shipments</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{totals.total_kg} kg</td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {totals.total_share_pct > 0 ? `${Math.round(totals.total_share_pct)}%` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#176B40]">
                  {totals.total_chakra_cost > 0 ? formatInr(totals.total_chakra_cost) : '—'}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {formatInr(totals.total_traditional_cost)}
                </td>
                <td className="py-2.5 px-3.5 text-xs text-[#176B40] whitespace-nowrap">
                  {totals.total_savings > 0 ? `Save ${formatInr(totals.total_savings)}` : 'Pending run'}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
};
