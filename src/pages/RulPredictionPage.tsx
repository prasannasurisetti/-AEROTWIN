import React from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const RulPredictionPage: React.FC = () => {
  const { snapshot } = useAeroTwin();
  const rul = snapshot?.latestRul;
  const history = snapshot?.recentRulHistory ?? [];

  const chartData = history.map((pt, idx) => ({
    idx: idx + 1,
    time: new Date(pt.timestamp).toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' }),
    rul: pt.estimatedRulHours,
    lower: pt.lowerBoundHours,
    upper: pt.upperBoundHours,
    health: pt.healthScore,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            RANDOM FOREST REGRESSOR · {snapshot?.mlInfo.randomForestTrees ?? 24} TREES · {snapshot?.mlInfo.randomForestTrainedOn ?? 720} SYNTHETIC TRAJECTORY SAMPLES
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Remaining Useful Life (RUL)</h1>
        </div>
        <div className="text-xs font-mono-num text-slate-400">
          Last update: {rul ? new Date(rul.timestamp).toLocaleTimeString([], { hour12: false }) : '--'}
        </div>
      </div>

      {/* Explicit Transparency Banner */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <span className="text-cyan-400 font-semibold block">Synthetic Training Data</span>
          <p className="text-slate-400 mt-0.5">
            Trained on 36 reproducible simulated run-to-degradation trajectories covering thermal, lubrication, and vibration drift.
          </p>
        </div>
        <div>
          <span className="text-blue-400 font-semibold block">Model Predictions</span>
          <p className="text-slate-400 mt-0.5">
            Outputs mean prediction and ±1σ ensemble spread across 24 regression trees evaluated on live Digital Twin features.
          </p>
        </div>
        <div>
          <span className="text-amber-400 font-semibold block">Real-World Validation Status</span>
          <p className="text-slate-400 mt-0.5">
            Not validated on physical fleet run-to-failure datasets. Do not treat synthetic hours as certified aircraft maintenance intervals.
          </p>
        </div>
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="text-xs text-slate-400">Estimated Remaining Life</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono-num text-3xl font-bold text-white">
              {rul ? rul.estimatedRulHours.toFixed(1) : '--'}
            </span>
            <span className="text-xs font-mono-num text-slate-400">hours</span>
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-cyan-400">
            Range {rul ? `${rul.lowerBoundHours} – ${rul.upperBoundHours} h` : '--'}
          </div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="text-xs text-slate-400">Prediction Uncertainty (±1σ)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono-num text-3xl font-bold text-amber-400">
              {rul ? `±${rul.uncertaintyHours.toFixed(1)}` : '--'}
            </span>
            <span className="text-xs font-mono-num text-slate-400">hours</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Ensemble tree variance</div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="text-xs text-slate-400">Degradation Trend</div>
          <div
            className={`mt-2 text-lg font-display font-semibold ${
              rul?.degradationTrend === 'ACCELERATING_DECLINE'
                ? 'text-red-400'
                : rul?.degradationTrend === 'MODERATE_DECLINE'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
            }`}
          >
            {rul ? rul.degradationTrend.replaceAll('_', ' ') : '--'}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            Est. slope ~{rul?.degradationRatePerHour.toFixed(2) ?? '0.00'} pts/hr
          </div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="text-xs text-slate-400">Model Runtime Status</div>
          <div className="mt-2 text-lg font-display font-semibold text-cyan-300">
            {rul?.modelStatus ?? 'READY'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 truncate">
            {rul?.modelEngine ?? 'TypeScript Random Forest'}
          </div>
        </div>
      </div>

      {/* Degradation Curve & Feature Contributions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">
            Predicted RUL Trajectory &amp; Uncertainty Band
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis yAxisId="left" stroke="#06B6D4" fontSize={10} />
                <YAxis yAxisId="right" orientation="right" stroke="#10B981" fontSize={10} domain={[0, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="upper"
                  name="Upper Bound (h)"
                  stroke="none"
                  fill="#06B6D4"
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="rul"
                  name="Predicted RUL (h)"
                  stroke="#06B6D4"
                  strokeWidth={2.4}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="lower"
                  name="Lower Bound (h)"
                  stroke="#38BDF8"
                  strokeDasharray="4 4"
                  strokeWidth={1.2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="health"
                  name="Health Score"
                  stroke="#10B981"
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-4 bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">
            Feature Drift vs Synthetic Baseline (%)
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rul?.featureContributions ?? []}
                layout="vertical"
                margin={{ left: 10, right: 16 }}
              >
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis type="number" stroke="#64748B" fontSize={10} domain={[-100, 100]} />
                <YAxis type="category" dataKey="feature" stroke="#94A3B8" fontSize={10} width={115} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Bar dataKey="impact" name="Relative Shift (%)" fill="#3B82F6" radius={[0, 3, 3, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
