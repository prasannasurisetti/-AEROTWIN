import React, { useEffect, useState } from 'react';
import { Download, Save } from 'lucide-react';
import { EngineProfile, SystemConfiguration } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

interface StorageSummary {
  backend: string;
  filePath: string;
  counts: Record<string, number>;
}

export const SettingsPage: React.FC = () => {
  const { showToast, refreshSnapshot } = useAeroTwin();
  const [config, setConfig] = useState<SystemConfiguration | null>(null);
  const [engine, setEngine] = useState<EngineProfile | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = (await res.json()) as {
          config: SystemConfiguration;
          engine: EngineProfile;
          storage: StorageSummary;
        };
        setConfig(data.config);
        setEngine(data.engine);
        setStorage(data.storage);
      }
    };
    void load();
  }, []);

  if (!config || !engine) {
    return <div className="p-8 text-sm text-slate-400 font-mono-num">Loading system configuration...</div>;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, engine }),
      });
      if (res.ok) {
        showToast('System configuration saved.', 'success');
        await refreshSnapshot();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">SYSTEM &amp; RUNTIME CONFIGURATION</div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Settings</h1>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/database/export"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON DB
          </a>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Engine Profile */}
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-white">Engine Configuration</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="col-span-2 block">
              <span className="text-slate-400 block mb-1">Engine Label</span>
              <input
                type="text"
                value={engine.name}
                onChange={(e) => setEngine({ ...engine, name: e.target.value })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">CHT Warning (°C)</span>
              <input
                type="number"
                value={engine.nominalLimits.chtWarn}
                onChange={(e) =>
                  setEngine({
                    ...engine,
                    nominalLimits: { ...engine.nominalLimits, chtWarn: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">Oil Press Floor (bar)</span>
              <input
                type="number"
                step="0.1"
                value={engine.nominalLimits.oilPressLowWarn}
                onChange={(e) =>
                  setEngine({
                    ...engine,
                    nominalLimits: { ...engine.nominalLimits, oilPressLowWarn: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">Vibration Warning (mm/s)</span>
              <input
                type="number"
                step="0.1"
                value={engine.nominalLimits.vibrationWarn}
                onChange={(e) =>
                  setEngine({
                    ...engine,
                    nominalLimits: { ...engine.nominalLimits, vibrationWarn: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">Rated RPM</span>
              <input
                type="number"
                value={engine.ratedRpm}
                onChange={(e) => setEngine({ ...engine, ratedRpm: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>
        </div>

        {/* Simulation & Edge Configuration */}
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-white">Simulation &amp; Edge Node</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-400 block mb-1">Tick Interval (ms)</span>
              <input
                type="number"
                min={300}
                max={4000}
                step={100}
                value={config.simulationSpeedMs}
                onChange={(e) => setConfig({ ...config, simulationSpeedMs: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">ML Anomaly Threshold</span>
              <input
                type="number"
                min={0.45}
                max={0.85}
                step={0.01}
                value={config.anomalyScoreThreshold}
                onChange={(e) => setConfig({ ...config, anomalyScoreThreshold: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">Edge Node ID</span>
              <input
                type="text"
                value={config.edgeNodeId}
                onChange={(e) => setConfig({ ...config, edgeNodeId: e.target.value })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block">
              <span className="text-slate-400 block mb-1">Edge Buffer Capacity</span>
              <input
                type="number"
                min={50}
                max={2000}
                value={config.edgeBufferCapacity}
                onChange={(e) => setConfig({ ...config, edgeBufferCapacity: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded font-mono-num text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="block col-span-2">
              <span className="text-slate-400 block mb-1">Sensor Noise Multiplier ({config.sensorNoiseScale.toFixed(1)}x)</span>
              <input
                type="range"
                min={0.2}
                max={2.5}
                step={0.1}
                value={config.sensorNoiseScale}
                onChange={(e) => setConfig({ ...config, sensorNoiseScale: Number(e.target.value) })}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Transparent Runtime Architecture Status */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-5 space-y-4">
        <h2 className="font-display text-sm font-semibold text-white">Active Runtime &amp; Integrations Status</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 bg-[#070C17] border border-[#1B2740] rounded-md">
            <div className="text-slate-400">Persistence Backend</div>
            <div className="mt-1 font-medium text-cyan-300">{storage?.backend ?? 'Local JSON Persistence'}</div>
            <div className="mt-1 text-[11px] font-mono-num text-slate-500">
              {storage ? `${storage.counts.telemetry} telemetry · ${storage.counts.missions} missions` : ''}
            </div>
          </div>

          <div className="p-3.5 bg-[#070C17] border border-[#1B2740] rounded-md">
            <div className="text-slate-400">ML Inference Runtime</div>
            <div className="mt-1 font-medium text-emerald-400">Node.js TypeScript Ensembles</div>
            <div className="mt-1 text-[11px] text-slate-500">
              Isolation Forest + Random Forest RUL (Python sklearn reference in /ml_service)
            </div>
          </div>

          <div className="p-3.5 bg-[#070C17] border border-[#1B2740] rounded-md">
            <div className="text-slate-400">Gemini Advisory Service</div>
            <div className={`mt-1 font-medium ${config.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {config.geminiConfigured ? `Connected (${config.geminiModel})` : 'Fallback Mode (Rule-Based)'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Managed server-side via environment variables. No keys exposed to frontend.
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
