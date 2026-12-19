import React, { useEffect, useState } from 'react';
import { ArrowRight, Cloud, CloudOff, Cpu, RefreshCw } from 'lucide-react';
import { EdgeSyncRecord } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

export const EdgeCloudPage: React.FC = () => {
  const { snapshot, toggleCloudConnectivity } = useAeroTwin();
  const [logs, setLogs] = useState<EdgeSyncRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const loadLogs = async () => {
    try {
      const res = await fetch('/api/edge/status');
      if (res.ok) {
        const data = (await res.json()) as { logs: EdgeSyncRecord[] };
        setLogs(data.logs);
      }
    } catch {
      // ignore transient errors
    }
  };

  useEffect(() => {
    void loadLogs();
    const id = setInterval(() => void loadLogs(), 2200);
    return () => clearInterval(id);
  }, []);

  if (!snapshot) return null;
  const edge = snapshot.edgeStatus;

  const handleToggle = async (nextOnline: boolean) => {
    setBusy(true);
    try {
      await toggleCloudConnectivity(nextOnline);
      await loadLogs();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            CLOUD–EDGE SYNCHRONIZATION · {edge.nodeId}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Edge &amp; Cloud Sync Architecture</h1>
        </div>

        <button
          disabled={busy}
          onClick={() => void handleToggle(!edge.isOnline)}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            edge.isOnline
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
          }`}
        >
          {busy ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : edge.isOnline ? (
            <CloudOff className="w-4 h-4" />
          ) : (
            <Cloud className="w-4 h-4" />
          )}
          {edge.isOnline ? 'Simulate Internet Loss' : 'Restore Cloud Connectivity'}
        </button>
      </div>

      {/* Live Topology Diagram */}
      <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-center">
        <div className="lg:col-span-4 bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-mono-num mb-2">
            <Cpu className="w-4 h-4" />
            EDGE PROCESSING LAYER
          </div>
          <h2 className="font-display text-base font-semibold text-white">{edge.nodeId}</h2>
          <p className="text-xs text-slate-400 mt-1">
            Validates sensor frames, filters invalid readings, runs local anomaly checks, and buffers offline records.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-mono-num">
            <div>
              <span className="text-slate-500 block">Received</span>
              <span className="text-white text-base font-semibold">{edge.totalReceived}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Local Health</span>
              <span className="text-cyan-300 text-base font-semibold">{edge.edgeHealthEstimate.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Invalid Filtered</span>
              <span className="text-amber-400 text-base font-semibold">{edge.totalFilteredInvalid}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Local Anomalies</span>
              <span className="text-red-400 text-base font-semibold">{edge.edgeAnomalyCount}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 text-center">
          <div
            className={`text-xs font-mono-num font-semibold mb-2 ${
              edge.isOnline ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {edge.isOnline ? 'UPLINK CONNECTED' : 'UPLINK DISCONNECTED'}
          </div>
          <div className="flex items-center gap-2 w-full justify-center">
            <div className={`h-0.5 flex-1 ${edge.isOnline ? 'bg-emerald-500/70' : 'bg-amber-500/40 border-b border-dashed border-amber-400'}`} />
            <ArrowRight className={`w-5 h-5 shrink-0 ${edge.isOnline ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div className={`h-0.5 flex-1 ${edge.isOnline ? 'bg-emerald-500/70' : 'bg-amber-500/40 border-b border-dashed border-amber-400'}`} />
          </div>
          <div className="mt-2 text-xs font-mono-num text-slate-400">
            Queue: {edge.bufferSize} / {edge.bufferCapacity} frames
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-500">
            {edge.isOnline ? `Latency ~${edge.lastLatencyMs}ms` : 'Cloud sync paused · buffering'}
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#0C1322] border border-[#1B2740] rounded-lg p-5">
          <div className="flex items-center gap-2 text-blue-400 text-xs font-mono-num mb-2">
            <Cloud className="w-4 h-4" />
            CLOUD DIGITAL TWIN LAYER
          </div>
          <h2 className="font-display text-base font-semibold text-white">AeroTwin Cloud Store</h2>
          <p className="text-xs text-slate-400 mt-1">
            Receives timestamp-ordered frames, skips duplicate IDs, synchronizes Twin, and executes ML ensembles.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs font-mono-num">
            <div>
              <span className="text-slate-500 block">Total Synced</span>
              <span className="text-emerald-400 text-base font-semibold">{edge.totalSynced}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Dup Skipped</span>
              <span className="text-cyan-300 text-base font-semibold">{edge.totalDuplicatesSkipped}</span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-500 block">Last Sync Timestamp</span>
              <span className="text-slate-200">
                {edge.lastSyncAt ? new Date(edge.lastSyncAt).toLocaleString() : 'Pending'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Buffer Preview & Sync Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Local Edge Buffer Queue</h2>
            <span className="text-xs font-mono-num text-amber-400">{edge.bufferSize} queued</span>
          </div>
          {edge.recentBufferPreview.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Buffer empty. Click &ldquo;Simulate Internet Loss&rdquo; to watch frames accumulate locally.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono-num text-left">
                <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740]">
                  <tr>
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3 text-right">RPM</th>
                    <th className="py-2 px-3 text-right">CHT</th>
                    <th className="py-2 px-3 text-right">Oil</th>
                    <th className="py-2 px-3 text-right">Vib</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2740]">
                  {edge.recentBufferPreview.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2 px-3 text-slate-400">
                        {new Date(b.timestamp).toLocaleTimeString([], { hour12: false })}
                      </td>
                      <td className="py-2 px-3 text-right text-white">{b.rpm}</td>
                      <td className="py-2 px-3 text-right text-white">{b.cht.toFixed(1)}</td>
                      <td className="py-2 px-3 text-right text-white">{b.oilPressure.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right text-white">{b.vibration.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="xl:col-span-7 bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Synchronization Event Log</h2>
            <span className="text-[11px] font-mono-num text-slate-400">{logs.length} recent events</span>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-[#1B2740]">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No sync events logged yet.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2 font-mono-num">
                    <span
                      className={
                        l.eventType === 'OFFLINE_DETECTED'
                          ? 'text-amber-400 font-semibold'
                          : l.eventType === 'RECONNECT_SYNC'
                            ? 'text-emerald-400 font-semibold'
                            : l.eventType === 'VALIDATION_FILTER'
                              ? 'text-red-400 font-semibold'
                              : 'text-cyan-400'
                      }
                    >
                      {l.eventType}
                    </span>
                    <span className="text-slate-500">
                      {new Date(l.timestamp).toLocaleTimeString([], { hour12: false })}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{l.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
