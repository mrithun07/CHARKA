import React from 'react';
import { TrendingDown } from 'lucide-react';
import { formatInr } from '../api/client';
import type { DashboardPayload } from '../types/chakra';

export const SavingsComparisonCard: React.FC<{
  comparison: DashboardPayload['savings_comparison'];
  disclaimer: string;
}> = ({ comparison, disclaimer }) => {
  const hasOptimised = comparison.chakra_outbound_total > 0;

  return (
    <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <TrendingDown className="w-4 h-4 text-[#176B40]" />
          <span>Savings Comparison</span>
        </h2>
        {hasOptimised && (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#DDF2DF] text-[#103D2B] tabular-nums">
            {comparison.savings_pct}% saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="p-2.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
          <p className="text-[#647067]">Traditional Est.</p>
          <p className="mt-1 text-sm font-bold text-[#26332D] tabular-nums">
            {hasOptimised ? formatInr(comparison.traditional_outbound_total) : '—'}
          </p>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
          <p className="text-[#647067]">CHAKRA Pooled</p>
          <p className="mt-1 text-sm font-bold text-[#176B40] tabular-nums">
            {hasOptimised ? formatInr(comparison.chakra_outbound_total) : '—'}
          </p>
        </div>
        <div className="p-2.5 rounded-lg bg-[#DDF2DF]/60 border border-[#BBE2C0]">
          <p className="text-[#103D2B] font-medium">Total Savings</p>
          <p className="mt-1 text-sm font-bold text-[#103D2B] tabular-nums">
            {hasOptimised ? formatInr(comparison.total_farmer_savings) : '—'}
          </p>
        </div>
      </div>

      {hasOptimised && comparison.individual_farmers.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-[#EEF2EE]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#647067]">
            Individual Farmer Savings
          </p>
          {comparison.individual_farmers.map((f) => (
            <div key={f.farmer_name} className="flex items-center justify-between text-xs py-1">
              <span className="text-[#26332D]">
                <strong>{f.farmer_name}</strong> ({f.crop_type} · {f.quantity_kg} kg)
              </span>
              {f.chakra_cost > 0 ? (
                <span className="tabular-nums text-[#647067]">
                  {formatInr(f.traditional_cost)} →{' '}
                  <strong className="text-[#176B40]">{formatInr(f.chakra_cost)}</strong>{' '}
                  <span className="text-[#258A4B] font-semibold">(-{formatInr(f.savings_amount)})</span>
                </span>
              ) : (
                <span className="tabular-nums text-[#9A630E] font-medium">
                  Pending (solo est. {formatInr(f.traditional_cost)})
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-[#647067] leading-snug">{disclaimer}</p>
    </section>
  );
};
