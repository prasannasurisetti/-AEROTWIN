import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { AnomalyEvent, MissionSummary, SCENARIO_META, TelemetryRecord } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const MissionReplayPage: React.FC = () => {
  const { selectedReplayMissionId, setSelectedReplayMissionId } = useAeroTwin();
  const [missions, setMissions] = useState<MissionSummary[]>([]);
  const [mission, setMission] = useState<MissionSummary | null>(null);
  const [records, setRecords] = useState<TelemetryRecord[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyEvent[]>([]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadList = async () => {
      try {
        const res = await fetch('/api/missions');
        if (res.ok) {
          const data = (await res.json()) as { missions: MissionSummary[] };
          setMissions(data.missions);
          if (!selectedReplayMissionId && data.missions.length > 0) {
            const preferred = data.missions.find((m) => m.id === 'MSN-SAMPLE-DEG') ?? data.missions[0];
            setSelectedReplayMissionId(preferred.id);
          }
        }
      } finally {
        setLoading(false);
      }
    };
    void loadList();
  }, [selectedReplayMissionId, setSelectedReplayMissionId]);

  useEffect(() => {
    if (!selectedReplayMissionId) return;
    setPlaying(false);
    setCursor(0);
    setLoading(true);
    const loadReplay = async () => {
      try {
        const res = await fetch(`/api/missions/${selectedReplayMissionId}/replay`);
        if (res.ok) {
          const data = (await res.json()) as {
            mission: MissionSummary;
            records: TelemetryRecord[];
            anomalies: AnomalyEvent[];
          };
          setMission(data.mission);
          setRecords(data.records);
          setAnomalies(data.anomalies);
        }
      } finally {
        setLoading(false);
      }
    };
    void loadReplay();
  }, [selectedReplayMissionId]);

  useEffect(() => {
    if (!playing || records.length === 0) return;
    const ms = Math.max(120, Math.round(700 / speed));
    const id = setInterval(() => {
      setCursor((prev) => {
        if (prev + 1 >= records.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => clearInterval(id);
  }, [playing, records.length, speed]);

  const current = records[cursor] ?? null;
  const chartData = records.map((r, i) => ({
    step: i + 1,
    rpm: Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : null,
    cht: Number.isFinite(r.sensors.cht) ? r.sensors.cht : null,
    oilPressure: Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure : null,
    vibration: Number.isFinite(r.sensors.vibration) ? r.sensors.vibration : null,
    health: r.edgeHealthScore,
  }));

  const currentAnomalies = current ? anomalies.filter((a) => a.telemetryId === current.id) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">HISTORICAL TELEMETRY TIMELINE</div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Mission Replay</h1>
        </div>

        <select
          value={selectedReplayMissionId ?? ''}
          onChange={(e) => setSelectedReplayMissionId(e.target.value)}
          className="px-3.5 py-2 bg-[#0C1322] border border-[#273759] rounded-md text-xs text-white focus:outline-none focus:border-cyan-400"
        >
          {missions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({SCENARIO_META[m.scenario]?.shortLabel ?? m.scenario})
            </option>
          ))}
        </select>
      </div>

      {loading && records.length === 0 ? (
        <div className="p-8 text-sm text-slate-400 font-mono-num">Loading mission replay frames...</div>
      ) : !mission || records.length === 0 ? (
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-10 text-center text-sm text-slate-400">
          No telemetry frames saved for this mission yet. Launch a mission in Mission Simulator first.
        </div>
      ) : (
        <>
          {/* Mission Summary Header */}
          <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-xs font-mono-num">
            <div>
              <span className="text-slate-500 block">Scenario</span>
              <span className="text-white font-semibold">{SCENARIO_META[mission.scenario]?.shortLabel}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Duration</span>
              <span className="text-white font-semibold">{mission.durationSec}s</span>
            </div>
            <div>
              <span className="text-slate-500 block">Frames</span>
              <span className="text-white font-semibold">{records.length}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Anomalies</span>
              <span className={anomalies.length > 0 ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                {anomalies.length} logged
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Initial Health</span>
              <span className="text-slate-200">{mission.initialHealth.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Final Health</span>
              <span className="text-cyan-300 font-semibold">{mission.finalHealth.toFixed(1)}</span>
            </div>
          </div>

          {/* Playback Controls & Scrubber */}
          <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (cursor >= records.length - 1) setCursor(0);
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? 'Pause' : 'Play Replay'}
                </button>
                <button
                  onClick={() => {
                    setPlaying(false);
                    setCursor(0);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restart
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-mono-num">
                <span className="text-slate-400 mr-1">Speed:</span>
                {[0.5, 1, 2, 4].map((s) => (
                  <button
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={`px-2.5 py-1 rounded cursor-pointer ${
                      speed === s ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-[#070C17] text-slate-400 hover:text-white'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <input
                type="range"
                min={0}
                max={Math.max(0, records.length - 1)}
                value={cursor}
                onChange={(e) => {
                  setPlaying(false);
                  setCursor(Number(e.target.value));
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[11px] font-mono-num text-slate-400">
                <span>
                  Frame {cursor + 1} / {records.length}
                </span>
                <span>
                  {current ? new Date(current.timestamp).toLocaleString() : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Synchronized Sensor Snapshot */}
          {current && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'RPM', value: Number.isFinite(current.sensors.rpm) ? current.sensors.rpm.toFixed(0) : 'NaN', unit: 'RPM' },
                { label: 'CHT', value: Number.isFinite(current.sensors.cht) ? current.sensors.cht.toFixed(1) : 'NaN', unit: '°C' },
                { label: 'EGT', value: Number.isFinite(current.sensors.egt) ? current.sensors.egt.toFixed(1) : 'NaN', unit: '°C' },
                { label: 'Oil Press', value: Number.isFinite(current.sensors.oilPressure) ? current.sensors.oilPressure.toFixed(2) : 'NaN', unit: 'bar' },
                { label: 'Vibration', value: Number.isFinite(current.sensors.vibration) ? current.sensors.vibration.toFixed(2) : 'NaN', unit: 'mm/s' },
                { label: 'Health Score', value: current.edgeHealthScore.toFixed(1), unit: '/100' },
              ].map((m) => (
                <div key={m.label} className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-400">{m.label}</div>
                  <div className="mt-1 font-mono-num text-xl font-semibold text-white">
                    {m.value} <span className="text-xs text-slate-500">{m.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {currentAnomalies.length > 0 && (
            <div className="bg-[#1A1308] border border-amber-500/40 rounded-lg p-3 text-xs text-amber-200">
              <strong>Anomaly at Frame {cursor + 1}:</strong> {currentAnomalies.map((a) => a.summary).join(' | ')}
            </div>
          )}

          {/* Replay Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
              <h2 className="font-display text-sm font-semibold text-white mb-3">CHT &amp; Engine Health Timeline</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                    <XAxis dataKey="step" stroke="#64748B" fontSize={10} />
                    <YAxis yAxisId="left" stroke="#F59E0B" fontSize={10} />
                    <YAxis yAxisId="right" orientation="right" stroke="#10B981" fontSize={10} domain={[0, 100]} />
                    <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                    <ReferenceLine x={cursor + 1} stroke="#06B6D4" strokeWidth={2} />
                    <Line yAxisId="left" type="monotone" dataKey="cht" name="CHT (°C)" stroke="#F59E0B" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line yAxisId="right" type="monotone" dataKey="health" name="Health Score" stroke="#10B981" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
              <h2 className="font-display text-sm font-semibold text-white mb-3">Oil Pressure &amp; Vibration Timeline</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                    <XAxis dataKey="step" stroke="#64748B" fontSize={10} />
                    <YAxis yAxisId="left" stroke="#10B981" fontSize={10} />
                    <YAxis yAxisId="right" orientation="right" stroke="#3B82F6" fontSize={10} />
                    <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                    <ReferenceLine x={cursor + 1} stroke="#06B6D4" strokeWidth={2} />
                    <Line yAxisId="left" type="monotone" dataKey="oilPressure" name="Oil Press (bar)" stroke="#10B981" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line yAxisId="right" type="monotone" dataKey="vibration" name="Vibration (mm/s)" stroke="#3B82F6" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
