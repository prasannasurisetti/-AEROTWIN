import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from 'recharts';
import { AnomalyEvent, AnomalyMethod } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

interface AnomaliesPayload {
  events: AnomalyEvent[];
  stats: {
    thresholdCount: number;
    isolationForestCount: number;
    residualCount: number;
    criticalCount: number;
    warningCount: number;
  };
  modelInfo: {
    trees: number;
    sampleSize: number;
    trainedOn: number;
    features: string[];
  };
  liveEvaluation: {
    mlScore: number;
    mlIsAnomaly: boolean;
    threshold: number;
    featureZScores: Array<{ feature: string; zScore: number }>;
  } | null;
}

export const FaultDetectionPage: React.FC = () => {
  const { snapshot } = useAeroTwin();
  const [filterMethod, setFilterMethod] = useState<'ALL' | AnomalyMethod>('ALL');
  const [data, setData] = useState<AnomaliesPayload | null>(null);

  useEffect(() => {
    const fetchAnomalies = async () => {
      try {
        const res = await fetch('/api/anomalies');
        if (res.ok) setData((await res.json()) as AnomaliesPayload);
      } catch {
        // ignore
      }
    };
    void fetchAnomalies();
    const id = setInterval(() => void fetchAnomalies(), 2500);
    return () => clearInterval(id);
  }, []);

  const events = (data?.events ?? []).filter((e) => filterMethod === 'ALL' || e.method === filterMethod);
  const live = data?.liveEvaluation;

  const zData = (live?.featureZScores ?? []).map((f) => ({
    feature: f.feature.replace('Residual', 'Res'),
    absZ: Math.min(6, Math.abs(f.zScore)),
    rawZ: f.zScore,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            ISOLATION FOREST · {data?.modelInfo.trees ?? 64} TREES · {data?.modelInfo.trainedOn ?? 640} SYNTHETIC NORMAL SAMPLES
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">AI-Powered Anomaly Detection</h1>
        </div>
      </div>

      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg px-4 py-2.5 text-xs text-slate-300">
        {snapshot?.mlInfo.runtimeNote ??
          'Statistical anomaly detection flags unusual behavior relative to synthetic normal operating envelopes. It does not claim to identify a specific validated mechanical fault.'}
      </div>

      {/* Summary Classification Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400">Live Isolation Forest Score</div>
          <div
            className={`mt-1.5 font-mono-num text-3xl font-bold ${
              live?.mlIsAnomaly ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {live ? live.mlScore.toFixed(3) : '--'}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            Class: {live ? (live.mlIsAnomaly ? 'ABNORMAL' : 'NORMAL') : '--'} · Thresh {live?.threshold.toFixed(2) ?? '0.56'}
          </div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400">ML Isolation Forest Events</div>
          <div className="mt-1.5 font-mono-num text-3xl font-bold text-cyan-400">
            {data?.stats.isolationForestCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Multivariate statistical outliers</div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400">Physics-Residual Events</div>
          <div className="mt-1.5 font-mono-num text-3xl font-bold text-amber-400">
            {data?.stats.residualCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Early Actual − Expected drift</div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400">Threshold Alarm Events</div>
          <div className="mt-1.5 font-mono-num text-3xl font-bold text-red-400">
            {data?.stats.thresholdCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Conventional fixed-limit trips</div>
        </div>
      </div>

      {/* Feature Deviation Attribution Chart */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-sm font-semibold text-white">
            Normalized Feature Shift Magnitude (|z-score| vs Synthetic Baseline)
          </h2>
          <span className="text-[11px] font-mono-num text-slate-400">≥ 2.5σ indicates strong deviation</span>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={zData} layout="vertical" margin={{ left: 30, right: 20 }}>
              <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
              <XAxis type="number" stroke="#64748B" fontSize={10} domain={[0, 6]} />
              <YAxis type="category" dataKey="feature" stroke="#94A3B8" fontSize={11} width={115} />
              <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
              <ReferenceLine x={2.5} stroke="#F59E0B" strokeDasharray="4 4" />
              <Bar dataKey="absZ" name="|z-score|" fill="#06B6D4" radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Event History Table */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2740] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-white">Detection Event History</h2>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#070C17] border border-[#1B2740] rounded-md">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: AnomalyMethod.ISOLATION_FOREST, label: 'ML Isolation Forest' },
                { id: AnomalyMethod.PHYSICS_RESIDUAL, label: 'Physics Residual' },
                { id: AnomalyMethod.THRESHOLD, label: 'Threshold' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                onClick={() => setFilterMethod(btn.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                  filterMethod === btn.id ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740] font-mono-num sticky top-0">
              <tr>
                <th className="py-2.5 px-3">Time</th>
                <th className="py-2.5 px-3">Detector</th>
                <th className="py-2.5 px-3">Severity</th>
                <th className="py-2.5 px-3 text-right">Score</th>
                <th className="py-2.5 px-3">Affected Sensor</th>
                <th className="py-2.5 px-3">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2740]">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No events match the selected detector filter.
                  </td>
                </tr>
              ) : (
                events.slice(0, 60).map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#111B30]">
                    <td className="py-2.5 px-3 font-mono-num text-slate-400 whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleTimeString([], { hour12: false })}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-cyan-300 whitespace-nowrap">
                      {ev.method.replaceAll('_', ' ')}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono-num font-semibold whitespace-nowrap ${
                        ev.severity === 'CRITICAL'
                          ? 'text-red-400'
                          : ev.severity === 'HIGH'
                            ? 'text-amber-400'
                            : 'text-slate-200'
                      }`}
                    >
                      {ev.severity}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-right text-slate-100">
                      {ev.score.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">{ev.affectedSensor}</td>
                    <td className="py-2.5 px-3 text-slate-400 max-w-md">{ev.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
