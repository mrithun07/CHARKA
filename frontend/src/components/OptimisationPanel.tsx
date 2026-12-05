import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatInr } from '../api/client';
import type { DashboardPayload, OptimisationStepItem } from '../types/chakra';

export const OPTIMISATION_SEQUENCE_LABELS = [
  'Analysing available shipments',
  'Identifying compatible farmer loads',
  'Pooling shipments',
  'Checking vehicle capacity',
  'Assigning the optimal vehicle',
  'Searching for return cargo',
  'Calculating transparent pricing',
  'Generating the round-trip route',
];

interface OptimisationPanelProps {
  dashboard: DashboardPayload;
  running: boolean;
  activeStepIndex: number;
  stepsResult: OptimisationStepItem[];
  lastRecovery: Record<string, any> | null;
  onRunOptimisation: () => void;
  onRequestCancellation: () => void;
}

export const OptimisationPanel: React.FC<OptimisationPanelProps> = ({
  dashboard,
  running,
  activeStepIndex,
  stepsResult,
  lastRecovery,
  onRunOptimisation,
  onRequestCancellation,
}) => {
  const [showExplain, setShowExplain] = useState(false);

  const completedSteps = running
    ? Math.max(0, activeStepIndex)
    : stepsResult.length > 0
    ? 8
    : 0;
  const progressPct = Math.round((completedSteps / 8) * 100);
  const explanation = dashboard.active_trip?.explanation || {};
  const scoringRows: any[] = explanation.vehicle_scoring || [];

  return (
    <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#176B40]" />
              <span>CHAKRA Optimisation Engine</span>
            </h2>
            <p className="text-xs text-[#647067] mt-0.5">
              OR-Tools round-trip pooling, capacity fit &amp; return cargo matching
            </p>
          </div>
          {dashboard.active_trip && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#DDF2DF] text-[#103D2B] whitespace-nowrap shrink-0">
              {dashboard.active_trip.trip_code}
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div className="mt-3.5 space-y-2">
          <button
            type="button"
            onClick={onRunOptimisation}
            disabled={running}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>OPTIMISING ROUND TRIP…</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>RUN CHAKRA OPTIMISATION</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onRequestCancellation}
            disabled={running || !dashboard.active_trip}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] hover:bg-[#FDF4E3] hover:border-[#E9A23B] text-xs font-semibold text-[#26332D] transition-colors disabled:opacity-45"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-[#E9A23B]" />
            <span>Simulate Vehicle Cancellation &amp; Recovery</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-[#647067]">
              {running
                ? `Step ${Math.min(8, activeStepIndex + 1)} of 8: ${OPTIMISATION_SEQUENCE_LABELS[Math.min(7, activeStepIndex)]}`
                : completedSteps === 8
                ? 'All 8 optimisation stages verified'
                : 'Ready to optimise pending demo shipments'}
            </span>
            <span className="font-semibold text-[#176B40] tabular-nums">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#EDF2EC] overflow-hidden">
            <div
              className="h-full bg-[#176B40] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 8-Step Sequence List */}
        <ol className="mt-3.5 space-y-1.5">
          {OPTIMISATION_SEQUENCE_LABELS.map((label, idx) => {
            const backendStep = stepsResult.find((s) => s.step === idx + 1);
            const isDone = running ? idx < activeStepIndex : Boolean(backendStep);
            const isCurrent = running && idx === activeStepIndex;

            return (
              <li
                key={label}
                className={`rounded-md px-2.5 py-1.5 text-xs border transition-colors ${
                  isCurrent
                    ? 'bg-[#DDF2DF]/60 border-[#258A4B] text-[#103D2B]'
                    : isDone
                    ? 'bg-[#F5F7F4] border-[#E2E8E2] text-[#26332D]'
                    : 'bg-white border-transparent text-[#647067]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {isCurrent ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#176B40] animate-spin shrink-0" />
                  ) : isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#258A4B] shrink-0" />
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full border border-[#CBD5CC] text-[9px] font-semibold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <span className={isDone || isCurrent ? 'font-medium' : ''}>{label}</span>
                </div>
                {isDone && backendStep?.detail && (
                  <p className="mt-0.5 pl-5 text-[11px] text-[#647067] leading-snug">
                    {backendStep.detail}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {/* Recovery Summary Banner (if triggered) */}
      {lastRecovery && (
        <div
          className={`mt-3 rounded-lg p-3 border text-xs ${
            lastRecovery.recovered
              ? 'bg-[#FDF4E3] border-[#E9A23B] text-[#26332D]'
              : 'bg-[#FDECEC] border-[#DC5555] text-[#7F1D1D]'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lastRecovery.recovered
                ? `Recovered: ${lastRecovery.cancelled_vehicle} → ${lastRecovery.replacement_vehicle}`
                : `Recovery Failed: ${lastRecovery.cancelled_vehicle}`}
            </span>
          </div>
          {lastRecovery.recovered ? (
            <p className="mt-1 text-[11px] leading-relaxed">
              Reassigned {lastRecovery.reassigned_shipments} farmer load(s) ({lastRecovery.outbound_kg} kg,{' '}
              {lastRecovery.new_utilisation_pct}% util) &amp;{' '}
              {lastRecovery.return_cargo_preserved ? `${lastRecovery.return_kg} kg return cargo preserved` : 'no return match'}.
              Cost delta: {lastRecovery.cost_delta >= 0 ? '+' : ''}
              {formatInr(lastRecovery.cost_delta)}.
            </p>
          ) : (
            <p className="mt-1 text-[11px] leading-relaxed">{lastRecovery.failure_reason}</p>
          )}
        </div>
      )}

      {/* Explainability Accordion */}
      {scoringRows.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[#E2E8E2]">
          <button
            type="button"
            onClick={() => setShowExplain((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[#176B40] hover:underline"
          >
            <span>Explainable Vehicle Assignment ({scoringRows.length} evaluated)</span>
            {showExplain ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showExplain && (
            <div className="mt-2 space-y-1.5 text-[11px]">
              {scoringRows.map((row) => (
                <div
                  key={row.registration}
                  className={`p-2 rounded border ${
                    row.registration === dashboard.vehicle_status?.registration
                      ? 'bg-[#DDF2DF]/60 border-[#258A4B]'
                      : 'bg-[#F5F7F4] border-[#E2E8E2]'
                  }`}
                >
                  <div className="flex justify-between font-semibold text-[#26332D]">
                    <span>
                      {row.registration} ({row.vehicle_type}, {row.capacity_kg} kg)
                    </span>
                    <span className="tabular-nums">Score: {row.total_score}</span>
                  </div>
                  {row.eligible ? (
                    <p className="text-[#647067] mt-0.5">
                      Deadhead {row.deadhead_km} km (₹{row.deadhead_cost}) + Slack penalty {row.slack_penalty} +
                      Cargo suitability {row.type_penalty}
                    </p>
                  ) : (
                    <p className="text-[#DC5555] mt-0.5">{row.reason}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
