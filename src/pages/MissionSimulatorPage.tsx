import React, { useEffect, useState } from 'react';
import { History, Play, Square } from 'lucide-react';
import { MissionSummary, SCENARIO_META, SimulationScenario } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const MissionSimulatorPage: React.FC = () => {
  const { snapshot, createMission, stopMission, setActivePage, setSelectedReplayMissionId } = useAeroTwin();
  const [missions, setMissions] = useState<MissionSummary[]>([]);
  const [name, setName] = useState('Endurance Thermal Test');
  const [scenario, setScenario] = useState<SimulationScenario>(SimulationScenario.ENVIRONMENTAL);
  const [ambientTemp, setAmbientTemp] = useState(28);
  const [altitude, setAltitude] = useState(1800);
  const [load, setLoad] = useState(74);
  const [submitting, setSubmitting] = useState(false);

  const loadMissions = async () => {
    try {
      const res = await fetch('/api/missions');
      if (res.ok) {
        const data = (await res.json()) as { missions: MissionSummary[] };
        setMissions(data.missions);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadMissions();
    const id = setInterval(() => void loadMissions(), 3500);
    return () => clearInterval(id);
  }, []);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await createMission({ name: name.trim(), scenario, ambientTemp, altitude, load });
      await loadMissions();
    } finally {
      setSubmitting(false);
    }
  };

  const activeMission = snapshot?.activeMission;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">SYNTHETIC FLIGHT PROFILE MANAGER</div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Mission Simulator</h1>
        </div>
        {activeMission && activeMission.status === 'ACTIVE' && (
          <button
            onClick={() => void stopMission(activeMission.id).then(loadMissions)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-md cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            Stop &amp; Save Active Mission
          </button>
        )}
      </div>

      {/* Create Mission Form */}
      <form onSubmit={handleLaunch} className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5 space-y-5">
        <h2 className="font-display text-sm font-semibold text-white">Create New Simulated Mission</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="msn-name" className="block text-xs text-slate-400 mb-1.5">
              Mission Name
            </label>
            <input
              id="msn-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded-md text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label htmlFor="msn-scenario" className="block text-xs text-slate-400 mb-1.5">
              Engine Scenario
            </label>
            <select
              id="msn-scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as SimulationScenario)}
              className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded-md text-sm text-white focus:outline-none focus:border-cyan-400"
            >
              {Object.values(SimulationScenario).map((sc) => (
                <option key={sc} value={sc}>
                  {SCENARIO_META[sc].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <div className="flex justify-between text-xs font-mono-num mb-1.5">
              <span className="text-slate-400">Ambient Temperature</span>
              <span className="text-cyan-300">{ambientTemp} °C</span>
            </div>
            <input
              type="range"
              min={-10}
              max={48}
              value={ambientTemp}
              onChange={(e) => setAmbientTemp(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono-num mb-1.5">
              <span className="text-slate-400">Simulated Altitude</span>
              <span className="text-cyan-300">{altitude} m MSL</span>
            </div>
            <input
              type="range"
              min={0}
              max={5500}
              step={100}
              value={altitude}
              onChange={(e) => setAltitude(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono-num mb-1.5">
              <span className="text-slate-400">Target Engine Load</span>
              <span className="text-cyan-300">{load} %</span>
            </div>
            <input
              type="range"
              min={25}
              max={100}
              value={load}
              onChange={(e) => setLoad(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {submitting ? 'Launching...' : 'Launch Simulated Mission'}
          </button>
        </div>
      </form>

      {/* Mission History Table */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-white">Saved Mission History</h2>
          <span className="text-xs font-mono-num text-slate-400">{missions.length} mission(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740] font-mono-num">
              <tr>
                <th className="py-2.5 px-4">Mission</th>
                <th className="py-2.5 px-3">Scenario</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Samples</th>
                <th className="py-2.5 px-3 text-right">Anomalies</th>
                <th className="py-2.5 px-3 text-right">Health Δ</th>
                <th className="py-2.5 px-3 text-right">Conditions</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2740]">
              {missions.map((m) => (
                <tr key={m.id} className="hover:bg-[#111B30]">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-white">{m.name}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">
                      {m.id} · {new Date(m.startedAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">{SCENARIO_META[m.scenario]?.shortLabel ?? m.scenario}</td>
                  <td
                    className={`py-2.5 px-3 font-mono-num font-semibold ${
                      m.status === 'ACTIVE' ? 'text-cyan-400' : 'text-emerald-400'
                    }`}
                  >
                    {m.status}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">{m.sampleCount}</td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono-num ${
                      m.anomalyCount > 0 ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {m.anomalyCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">
                    {m.initialHealth.toFixed(0)} → {m.finalHealth.toFixed(0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-400 whitespace-nowrap">
                    {m.ambientTemp}°C · {m.altitude}m · {m.targetLoad}%
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      onClick={() => {
                        setSelectedReplayMissionId(m.id);
                        setActivePage('mission-replay');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-[#273759] text-cyan-300 hover:bg-[#12203A] rounded cursor-pointer whitespace-nowrap"
                    >
                      <History className="w-3 h-3" />
                      Replay
                    </button>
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
