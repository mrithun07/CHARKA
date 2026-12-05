import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: LucideIcon;
  highlight?: boolean;
  badgeText?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  highlight = false,
  badgeText,
}) => {
  return (
    <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-medium uppercase tracking-wide text-[#647067]">{title}</p>
            {badgeText && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#DDF2DF] text-[#103D2B] whitespace-nowrap">
                {badgeText}
              </span>
            )}
          </div>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${
              highlight ? 'text-[#176B40]' : 'text-[#26332D]'
            }`}
          >
            {value}
          </p>
        </div>
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            highlight ? 'bg-[#DDF2DF] text-[#176B40]' : 'bg-[#F5F7F4] text-[#258A4B]'
          }`}
        >
          <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
        </div>
      </div>
      <div className="mt-3 pt-2.5 border-t border-[#F0F4F0]">
        <span className="text-xs text-[#647067] block leading-snug">{subtitle}</span>
      </div>
    </div>
  );
};
