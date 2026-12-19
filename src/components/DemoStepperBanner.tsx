import React from 'react';
import { Square, ArrowRight } from 'lucide-react';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const DemoStepperBanner: React.FC = () => {
  const { snapshot, stopDemo, setActivePage, setSelectedReplayMissionId } = useAeroTwin();
  const demo = snapshot?.demo;

  if (!demo || (demo.stageKey === 'idle' && !demo.active)) {
    return null;
  }

  const isComplete = demo.stageKey === 'complete';
  const pct = Math.round((demo.stageIndex / Math.max(1, demo.totalStages)) * 100);

  return (
    <div className="no-print mb-6 bg-[#0E182B] border border-cyan-500/40 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono-num text-cyan-400">
            <span>
              Demo Stage {demo.stageIndex} of {demo.totalStages}
            </span>
            <span aria-hidden="true">·</span>
            <span>{isComplete ? 'Completed' : 'Running'}</span>
            <span aria-hidden="true">·</span>
            <span>{pct}%</span>
          </div>
          <h3 className="mt-1 text-base font-display font-semibold text-white">{demo.label}</h3>
          <p className="mt-0.5 text-sm text-slate-300">{demo.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isComplete && snapshot?.activeMission && (
            <button
              onClick={() => {
                setSelectedReplayMissionId(snapshot.activeMission!.id);
                setActivePage('mission-replay');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Replay
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {!isComplete && (
            <button
              onClick={() => void stopDemo()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#16223A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3" />
              Stop Demo
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full bg-[#060A13] rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono-num text-slate-400">
        {[
          '1. Init Healthy',
          '2. Twin Sync',
          '3. Degradation',
          '4. Residuals',
          '5. ML Anomaly',
          '6. RUL & Advisory',
          '7. Offline Edge',
          '8. Reconnect Sync',
          '9. Saved Replay',
        ].map((lbl, idx) => {
          const stageNum = idx + 1;
          const active = stageNum === demo.stageIndex;
          const done = stageNum < demo.stageIndex || isComplete;
          return (
            <span
              key={lbl}
              className={active ? 'text-cyan-300 font-semibold' : done ? 'text-emerald-400' : 'text-slate-500'}
            >
              {done ? '✓ ' : active ? '▸ ' : ''}
              {lbl}
            </span>
          );
        })}
      </div>
    </div>
  );
};
