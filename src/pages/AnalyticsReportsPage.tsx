import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { AnomalyEvent, MissionSummary, TelemetryRecord } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const AnalyticsReportsPage: React.FC = () => {
  const { snapshot } = useAeroTwin();
  const [missions, setMissions] = useState<MissionSummary[]>([]);
  const [missionFilter, setMissionFilter] = useState<string>('ALL');
  const [telemetry, setTelemetry] = useState<TelemetryRecord[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyEvent[]>([]);

  useEffect(() => {
    const load = async () => {
      const mRes = await fetch('/api/missions');
      if (mRes.ok) {
        const mData = (await mRes.json()) as { missions: MissionSummary[] };
        setMissions(mData.missions);
      }
      const q = missionFilter !== 'ALL' ? `?missionId=${encodeURIComponent(missionFilter)}&limit=200` : '?limit=200';
      const [tRes, aRes] = await Promise.all([fetch(`/api/telemetry${q}`), fetch(`/api/anomalies${q}`)]);
      if (tRes.ok) {
        const tData = (await tRes.json()) as { records: TelemetryRecord[] };
        setTelemetry(tData.records);
      }
      if (aRes.ok) {
        const aData = (await aRes.json()) as { events: AnomalyEvent[] };
        setAnomalies(aData.events);
      }
    };
    void load();
  }, [missionFilter]);

  const series = telemetry.slice(-80).map((r, i) => ({
    idx: i + 1,
    rpm: Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : null,
    cht: Number.isFinite(r.sensors.cht) ? r.sensors.cht : null,
    oilPressure: Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure : null,
    vibration: Number.isFinite(r.sensors.vibration) ? r.sensors.vibration : null,
    health: r.edgeHealthScore,
  }));

  const distData = [
    { name: 'Isolation Forest', count: anomalies.filter((a) => a.method === 'ISOLATION_FOREST').length },
    { name: 'Physics Residual', count: anomalies.filter((a) => a.method === 'PHYSICS_RESIDUAL').length },
    { name: 'Threshold Alarm', count: anomalies.filter((a) => a.method === 'THRESHOLD').length },
  ];

  const missionComparison = missions.slice(0, 6).map((m) => ({
    name: m.name.slice(0, 16),
    finalHealth: m.finalHealth,
    anomalies: m.anomalyCount,
  }));

  const csvUrl =
    missionFilter !== 'ALL'
      ? `/api/telemetry/export/csv?missionId=${encodeURIComponent(missionFilter)}`
      : '/api/telemetry/export/csv';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">HISTORICAL FLEET &amp; MISSION TELEMETRY</div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Analytics &amp; Reports</h1>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <select
            value={missionFilter}
            onChange={(e) => setMissionFilter(e.target.value)}
            className="px-3 py-2 bg-[#0C1322] border border-[#273759] rounded-md text-xs text-white focus:outline-none focus:border-cyan-400"
          >
            <option value="ALL">All Missions</option>
            {missions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <a
            href={csvUrl}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Summary Report
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono-num">
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Filtered Samples</div>
          <div className="mt-1 text-2xl font-bold text-white">{telemetry.length}</div>
        </div>
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Anomalies Recorded</div>
          <div className="mt-1 text-2xl font-bold text-amber-400">{anomalies.length}</div>
        </div>
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Saved Missions</div>
          <div className="mt-1 text-2xl font-bold text-cyan-400">{missions.length}</div>
        </div>
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Current RUL Estimate</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">
            {snapshot?.latestRul ? `${snapshot.latestRul.estimatedRulHours.toFixed(1)}h` : '--'}
          </div>
        </div>
      </div>

      {/* Historical Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">Engine Health &amp; CHT Trend</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="idx" stroke="#64748B" fontSize={10} />
                <YAxis yAxisId="left" stroke="#10B981" fontSize={10} domain={[0, 100]} />
                <YAxis yAxisId="right" orientation="right" stroke="#F59E0B" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="health" name="Health Score" stroke="#10B981" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="cht" name="CHT (°C)" stroke="#F59E0B" strokeWidth={1.8} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">RPM, Oil Pressure &amp; Vibration</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="idx" stroke="#64748B" fontSize={10} />
                <YAxis yAxisId="left" stroke="#06B6D4" fontSize={10} />
                <YAxis yAxisId="right" orientation="right" stroke="#3B82F6" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Line yAxisId="left" type="monotone" dataKey="rpm" name="RPM" stroke="#06B6D4" strokeWidth={1.8} dot={false} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="vibration" name="Vibration (mm/s)" stroke="#3B82F6" strokeWidth={1.8} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">Anomaly Method Distribution</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distData}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Bar dataKey="count" name="Events" fill="#06B6D4" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <h2 className="font-display text-sm font-semibold text-white mb-3">Mission Final Health Comparison</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={missionComparison}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={10} domain={[0, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Bar dataKey="finalHealth" name="Final Health" fill="#3B82F6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
