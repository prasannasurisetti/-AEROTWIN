import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { SCENARIO_META, SimulationScenario, SimulatorState } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const LiveTelemetryPage: React.FC = () => {
  const { snapshot, controlSimulator } = useAeroTwin();

  if (!snapshot) {
    return <div className="p-8 text-sm text-slate-400 font-mono-num">Loading telemetry stream...</div>;
  }

  const data = snapshot.recentTelemetry.map((r) => ({
    time: new Date(r.timestamp).toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' }),
    rpm: Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : null,
    cht: Number.isFinite(r.sensors.cht) ? r.sensors.cht : null,
    egt: Number.isFinite(r.sensors.egt) ? r.sensors.egt : null,
    oilPressure: Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure : null,
    oilTemp: Number.isFinite(r.sensors.oilTemp) ? r.sensors.oilTemp : null,
    fuelFlow: Number.isFinite(r.sensors.fuelFlow) ? r.sensors.fuelFlow : null,
    vibration: Number.isFinite(r.sensors.vibration) ? r.sensors.vibration : null,
  }));

  const isRunning = snapshot.simulatorState === SimulatorState.RUNNING;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            SIMULATED TELEMETRY GENERATOR · {snapshot.simulatorState}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Live Telemetry &amp; Simulator</h1>
        </div>
        <div className="text-xs font-mono-num text-slate-400">
          Interval: {snapshot.speedMs}ms · Mission: {snapshot.activeMission?.id ?? '--'}
        </div>
      </div>

      {/* Simulator Controls */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {!isRunning ? (
              <button
                onClick={() =>
                  void controlSimulator({
                    action: snapshot.simulatorState === SimulatorState.PAUSED ? 'resume' : 'start',
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {snapshot.simulatorState === SimulatorState.PAUSED ? 'Resume' : 'Start Simulation'}
              </button>
            ) : (
              <button
                onClick={() => void controlSimulator({ action: 'pause' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-md cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            )}

            <button
              onClick={() => void controlSimulator({ action: 'stop' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop
            </button>

            <button
              onClick={() => void controlSimulator({ action: 'reset' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono-num">
            <label htmlFor="sim-speed" className="text-slate-400 whitespace-nowrap">
              Speed: {snapshot.speedMs}ms/tick
            </label>
            <input
              id="sim-speed"
              type="range"
              min={300}
              max={2800}
              step={100}
              value={snapshot.speedMs}
              onChange={(e) => void controlSimulator({ speedMs: Number(e.target.value) })}
              className="w-36 accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        {/* Scenario Selector A-G */}
        <div>
          <div className="text-xs font-medium text-slate-400 mb-2">Simulation Scenario (A–G)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2">
            {Object.values(SimulationScenario).map((sc) => {
              const meta = SCENARIO_META[sc];
              const active = snapshot.scenario === sc;
              return (
                <button
                  key={sc}
                  onClick={() => void controlSimulator({ scenario: sc })}
                  className={`text-left px-3 py-2.5 rounded-md border text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#12203A] border-cyan-500 text-cyan-200'
                      : 'bg-[#070C17] border-[#1B2740] text-slate-400 hover:text-slate-200 hover:border-[#273759]'
                  }`}
                >
                  <div className="font-semibold truncate">{meta.shortLabel}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{meta.label}</div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Active scenario: <span className="text-slate-200">{SCENARIO_META[snapshot.scenario].description}</span>
            {' '}Synthetic envelopes are documented for educational demonstration only.
          </p>
        </div>
      </div>

      {/* Multi-channel Telemetry Waveforms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          {
            title: 'RPM & Fuel Flow',
            lines: [
              { key: 'rpm', label: 'RPM', color: '#06B6D4', axis: 'left' as const },
              { key: 'fuelFlow', label: 'Fuel Flow (L/h)', color: '#38BDF8', axis: 'right' as const },
            ],
          },
          {
            title: 'CHT, EGT & Oil Temperature (°C)',
            lines: [
              { key: 'egt', label: 'EGT (°C)', color: '#EF4444', axis: 'left' as const },
              { key: 'cht', label: 'CHT (°C)', color: '#F59E0B', axis: 'right' as const },
              { key: 'oilTemp', label: 'Oil Temp (°C)', color: '#10B981', axis: 'right' as const },
            ],
          },
          {
            title: 'Oil Pressure (bar)',
            lines: [{ key: 'oilPressure', label: 'Oil Press (bar)', color: '#10B981', axis: 'left' as const }],
          },
          {
            title: 'Vibration RMS (mm/s)',
            lines: [{ key: 'vibration', label: 'Vibration (mm/s)', color: '#F59E0B', axis: 'left' as const }],
          },
        ].map((chart) => (
          <div key={chart.title} className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
            <h2 className="font-display text-sm font-semibold text-white mb-3">{chart.title}</h2>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data}>
                  <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                  <YAxis yAxisId="left" stroke="#64748B" fontSize={10} />
                  {chart.lines.some((l) => l.axis === 'right') && (
                    <YAxis yAxisId="right" orientation="right" stroke="#64748B" fontSize={10} />
                  )}
                  <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                  {chart.lines.map((l) => (
                    <Line
                      key={l.key}
                      yAxisId={l.axis}
                      type="monotone"
                      dataKey={l.key}
                      name={l.label}
                      stroke={l.color}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Telemetry Frame Stream Table */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-white">Recent Telemetry Frames</h2>
          <span className="text-[11px] font-mono-num text-slate-400">
            Showing latest {Math.min(14, snapshot.recentTelemetry.length)} records
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono-num text-left">
            <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740]">
              <tr>
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Condition</th>
                <th className="py-2.5 px-3 text-right">RPM</th>
                <th className="py-2.5 px-3 text-right">CHT °C</th>
                <th className="py-2.5 px-3 text-right">EGT °C</th>
                <th className="py-2.5 px-3 text-right">Oil bar</th>
                <th className="py-2.5 px-3 text-right">Vib mm/s</th>
                <th className="py-2.5 px-3 text-right">Load %</th>
                <th className="py-2.5 px-3">Edge Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2740]">
              {[...snapshot.recentTelemetry]
                .reverse()
                .slice(0, 14)
                .map((r) => (
                  <tr key={r.id} className="hover:bg-[#111B30]">
                    <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                      {new Date(r.timestamp).toLocaleTimeString([], { hour12: false })}
                    </td>
                    <td className="py-2 px-3 text-slate-200">{r.operatingCondition}</td>
                    <td className="py-2 px-3 text-right text-slate-100">
                      {Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : 'NaN'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-100">
                      {Number.isFinite(r.sensors.cht) ? r.sensors.cht.toFixed(1) : 'NaN'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-100">
                      {Number.isFinite(r.sensors.egt) ? r.sensors.egt.toFixed(1) : 'NaN'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-100">
                      {Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure.toFixed(2) : 'NaN'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-100">
                      {Number.isFinite(r.sensors.vibration) ? r.sensors.vibration.toFixed(2) : 'NaN'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300">{r.sensors.engineLoad}%</td>
                    <td
                      className={`py-2 px-3 ${
                        r.edgeProcessingStatus === 'FILTERED'
                          ? 'text-red-400'
                          : r.edgeProcessingStatus === 'FLAGGED'
                            ? 'text-amber-400'
                            : r.edgeProcessingStatus === 'BUFFERED'
                              ? 'text-cyan-400'
                              : 'text-emerald-400'
                      }`}
                    >
                      {r.edgeProcessingStatus}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
