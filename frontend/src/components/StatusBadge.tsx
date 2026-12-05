import React from 'react';

const STYLES: Record<string, string> = {
  assigned: 'bg-[#DDF2DF] text-[#103D2B] border-[#BBE2C0]',
  pooled: 'bg-[#DDF2DF] text-[#103D2B] border-[#BBE2C0]',
  accepted: 'bg-[#176B40] text-white border-[#176B40]',
  matched: 'bg-[#DDF2DF] text-[#103D2B] border-[#BBE2C0]',
  booked: 'bg-[#176B40] text-white border-[#176B40]',
  completed: 'bg-[#EDF2EC] text-[#26332D] border-[#D0DBD1]',
  available: 'bg-[#DDF2DF] text-[#103D2B] border-[#BBE2C0]',
  pending: 'bg-[#FDF4E3] text-[#9A630E] border-[#F4DAA5]',
  in_transit: 'bg-[#E3F1E7] text-[#176B40] border-[#BBE2C0]',
  cancelled: 'bg-[#FDECEC] text-[#A83232] border-[#F5BDBD]',
  unavailable: 'bg-[#FDECEC] text-[#A83232] border-[#F5BDBD]',
  recovery_failed: 'bg-[#FDECEC] text-[#A83232] border-[#F5BDBD]',
};

const LABELS: Record<string, string> = {
  assigned: 'Assigned',
  pooled: 'Pooled',
  accepted: 'Accepted',
  matched: 'Matched',
  booked: 'Booked',
  completed: 'Completed',
  available: 'Available',
  pending: 'Pending',
  in_transit: 'In Transit',
  cancelled: 'Cancelled',
  unavailable: 'Unavailable',
  recovery_failed: 'Recovery Needed',
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className = '' }) => {
  const key = status.toLowerCase();
  const style = STYLES[key] || 'bg-[#F5F7F4] text-[#647067] border-[#E2E8E2]';
  const label = LABELS[key] || status;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {label}
    </span>
  );
};
