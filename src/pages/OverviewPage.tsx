import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { ArrowRight, PlayCircle } from 'lucide-react';
import { EngineStatus, SCENARIO_META } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';
import { MetricCard } from '../components/MetricCard.tsx';
import { DemoStepperBanner } from '../components/DemoStepperBanner.tsx';

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' });
}

function fmt(val: number | undefined, decimals = 1): string {
  if (val === undefined || !Number.isFinite(val)) return 'NaN';
  return val.toFixed(decimals);
}

export const OverviewPage: React.FC = () => {
  const { snapshot, setActivePage, startDemo } = useAeroTwin();

  if (!snapshot) {
    return (
      <div className="p-8 text-center text-slate-400 font-mono-num text-sm">
        Initializing AeroTwin live telemetry stream...
      </div>
    );
  }

  const tel = snapshot.latestTelemetry;
  const s = tel?.sensors;
  const twin = snapshot.digitalTwin;
  const rul = snapshot.latestRul;
  const edge = snapshot.edgeStatus;
  const lim = snapshot.engine.nominalLimits;

  const healthStatus =
    twin?.status === EngineStatus.CRITICAL
      ? 'critical'
      : twin?.status === EngineStatus.WARNING
        ? 'warning'
        : 'normal';

  const chartData = snapshot.recentTelemetry.slice(-30).map((r) => ({
    time: formatTime(r.timestamp),
    rpm: Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : null,
    cht: Number.isFinite(r.sensors.cht) ? r.sensors.cht : null,
    egt: Number.isFinite(r.sensors.egt) ? r.sensors.egt : null,
    oilTemp: Number.isFinite(r.sensors.oilTemp) ? r.sensors.oilTemp : null,
    oilPressure: Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure : null,
    fuelFlow: Number.isFinite(r.sensors.fuelFlow) ? r.sensors.fuelFlow : null,
    vibration: Number.isFinite(r.sensors.vibration) ? r.sensors.vibration : null,
  }));

  const scenarioInfo = SCENARIO_META[snapshot.scenario];

  return (
    <div className="space-y-6">
      <DemoStepperBanner />

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num text-slate-400">
            <span className="text-cyan-400 font-semibold">
              {snapshot.engine.dataSource === 'SIMULATED' ? 'SIMULATED DATA' : 'HARDWARE-CONNECTED'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{snapshot.engine.name}</span>
            <span aria-hidden="true">·</span>
            <span>Scenario: {scenarioInfo.label}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            Engine Telemetry Overview
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => void startDemo()}
            disabled={snapshot.demo.active}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 disabled:bg-[#12203A] disabled:text-cyan-300 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PlayCircle className="w-4 h-4" />
            {snapshot.demo.active ? 'Demo Active' : 'START DEMO'}
          </button>
          <button
            onClick={() => setActivePage('digital-twin')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect Digital Twin
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 10 Key Engine Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <MetricCard
          label="Engine Health Score"
          value={twin ? twin.healthScore.toFixed(1) : '--'}
          unit="/100"
          status={healthStatus}
          statusText={twin?.status ?? 'INIT'}
          sublabel={`Twin sync ${twin?.syncLatencyMs ?? 0}ms`}
          onClick={() => setActivePage('digital-twin')}
        />
        <MetricCard
          label="Current RPM"
          value={fmt(s?.rpm, 0)}
          unit="RPM"
          status={!s || !Number.isFinite(s.rpm) ? 'warning' : 'neutral'}
          statusText={!s || !Number.isFinite(s.rpm) ? 'INVALID' : `${Math.round(s.engineLoad)}% load`}
          sublabel={`Exp ${twin?.expected.rpm ?? '--'} RPM`}
        />
        <MetricCard
          label="Cylinder Head Temp"
          value={fmt(s?.cht, 1)}
          unit="°C"
          status={
            !s || !Number.isFinite(s.cht) || s.cht >= lim.chtCrit
              ? 'critical'
              : s.cht >= lim.chtWarn
                ? 'warning'
                : 'normal'
          }
          statusText={
            !s || !Number.isFinite(s.cht)
              ? 'MISSING'
              : s.cht >= lim.chtCrit
                ? 'CRIT'
                : s.cht >= lim.chtWarn
                  ? 'WARN'
                  : 'OK'
          }
          delta={twin ? `Δ ${twin.residuals.cht >= 0 ? '+' : ''}${twin.residuals.cht}` : undefined}
          sublabel={`Warn ≥ ${lim.chtWarn}°C`}
        />
        <MetricCard
          label="Exhaust Gas Temp"
          value={fmt(s?.egt, 1)}
          unit="°C"
          status={
            !s || !Number.isFinite(s.egt) || s.egt >= lim.egtCrit
              ? 'critical'
              : s.egt >= lim.egtWarn
                ? 'warning'
                : 'normal'
          }
          statusText={
            !s || !Number.isFinite(s.egt)
              ? 'MISSING'
              : s.egt >= lim.egtCrit
                ? 'CRIT'
                : s.egt >= lim.egtWarn
                  ? 'WARN'
                  : 'OK'
          }
          delta={twin ? `Δ ${twin.residuals.egt >= 0 ? '+' : ''}${twin.residuals.egt}` : undefined}
          sublabel={`Warn ≥ ${lim.egtWarn}°C`}
        />
        <MetricCard
          label="Oil Pressure"
          value={fmt(s?.oilPressure, 2)}
          unit="bar"
          status={
            !s || !Number.isFinite(s.oilPressure) || s.oilPressure <= lim.oilPressLowCrit
              ? 'critical'
              : s.oilPressure <= lim.oilPressLowWarn
                ? 'warning'
                : 'normal'
          }
          statusText={
            !s || !Number.isFinite(s.oilPressure)
              ? 'MISSING'
              : s.oilPressure <= lim.oilPressLowCrit
                ? 'LOW CRIT'
                : s.oilPressure <= lim.oilPressLowWarn
                  ? 'LOW'
                  : 'OK'
          }
          delta={twin ? `Δ ${twin.residuals.oilPressure >= 0 ? '+' : ''}${twin.residuals.oilPressure}` : undefined}
          sublabel={`Floor ${lim.oilPressLowWarn} bar`}
        />
        <MetricCard
          label="Oil Temperature"
          value={fmt(s?.oilTemp, 1)}
          unit="°C"
          status={
            !s || !Number.isFinite(s.oilTemp) || s.oilTemp >= lim.oilTempCrit
              ? 'critical'
              : s.oilTemp >= lim.oilTempWarn
                ? 'warning'
                : 'normal'
          }
          statusText={s && s.oilTemp >= lim.oilTempWarn ? 'HIGH' : 'OK'}
          delta={twin ? `Δ ${twin.residuals.oilTemp >= 0 ? '+' : ''}${twin.residuals.oilTemp}` : undefined}
          sublabel={`Warn ≥ ${lim.oilTempWarn}°C`}
        />
        <MetricCard
          label="Fuel Flow"
          value={fmt(s?.fuelFlow, 2)}
          unit="L/h"
          status={!s || !Number.isFinite(s.fuelFlow) ? 'warning' : 'neutral'}
          statusText={s ? `${fmt(s.operatingHours, 1)}h total` : '--'}
          delta={twin ? `Δ ${twin.residuals.fuelFlow >= 0 ? '+' : ''}${twin.residuals.fuelFlow}` : undefined}
          sublabel={`Exp ${twin?.expected.fuelFlow ?? '--'} L/h`}
        />
        <MetricCard
          label="Vibration Level"
          value={fmt(s?.vibration, 2)}
          unit="mm/s"
          status={
            !s || !Number.isFinite(s.vibration) || s.vibration >= lim.vibrationCrit
              ? 'critical'
              : s.vibration >= lim.vibrationWarn
                ? 'warning'
                : 'normal'
          }
          statusText={
            s && s.vibration >= lim.vibrationCrit
              ? 'CRIT'
              : s && s.vibration >= lim.vibrationWarn
                ? 'HIGH'
                : 'OK'
          }
          delta={twin ? `Δ ${twin.residuals.vibration >= 0 ? '+' : ''}${twin.residuals.vibration}` : undefined}
          sublabel={`RMS warn ${lim.vibrationWarn}`}
        />
        <MetricCard
          label="Alternator Status"
          value={s ? `${s.alternatorVoltage.toFixed(1)}` : '--'}
          unit="V"
          status={
            s?.alternatorStatus === 'FAULT'
              ? 'critical'
              : s?.alternatorStatus === 'DEGRADED'
                ? 'warning'
                : 'normal'
          }
          statusText={s?.alternatorStatus ?? '--'}
          sublabel="Nom 14.1 V bus"
        />
        <MetricCard
          label="Predicted RUL"
          value={rul ? rul.estimatedRulHours.toFixed(1) : '--'}
          unit="h"
          status={
            !rul
              ? 'neutral'
              : rul.estimatedRulHours < 45
                ? 'critical'
                : rul.estimatedRulHours < 95
                  ? 'warning'
                  : 'normal'
          }
          statusText={rul ? `±${rul.uncertaintyHours}h` : 'SYNTHETIC'}
          sublabel="Random Forest est."
          onClick={() => setActivePage('rul-prediction')}
        />
      </div>

      {/* Live Status Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Cloud Synchronization</div>
            <div className={`mt-1 text-sm font-semibold ${edge.isOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
              {edge.isOnline ? 'Online · Synchronized' : `Offline · Buffering (${edge.bufferSize} queued)`}
            </div>
            <div className="mt-0.5 text-[11px] font-mono-num text-slate-500">
              {edge.totalSynced} synced · {edge.totalDuplicatesSkipped} dup skipped
            </div>
          </div>
          <button
            onClick={() => setActivePage('edge-cloud')}
            className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
          >
            Manage
          </button>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Active Anomalies Logged</div>
            <div className="mt-1 text-sm font-semibold text-white font-mono-num">
              {snapshot.alertStats.isolationForestCount} ML · {snapshot.alertStats.residualCount} Residual ·{' '}
              {snapshot.alertStats.thresholdCount} Threshold
            </div>
            <div className="mt-0.5 text-[11px] font-mono-num text-slate-500">
              {snapshot.alertStats.criticalCount} critical · {snapshot.alertStats.warningCount} warning
            </div>
          </div>
          <button
            onClick={() => setActivePage('fault-detection')}
            className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
          >
            Inspect
          </button>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Maintenance Queue</div>
            <div className="mt-1 text-sm font-semibold text-amber-300 font-mono-num">
              {snapshot.activeMaintenanceCount} open inspection item(s)
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Decision-support records only
            </div>
          </div>
          <button
            onClick={() => setActivePage('maintenance')}
            className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
          >
            Open
          </button>
        </div>
      </div>

      {/* Live Telemetry Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-white">RPM &amp; Vibration</h2>
            <span className="text-[11px] font-mono-num text-slate-400">Live sliding window</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis yAxisId="left" stroke="#06B6D4" fontSize={10} domain={[1500, 6200]} />
                <YAxis yAxisId="right" orientation="right" stroke="#F59E0B" fontSize={10} domain={[0, 10]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }}
                />
                <Line yAxisId="left" type="monotone" dataKey="rpm" name="RPM" stroke="#06B6D4" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="vibration" name="Vibration (mm/s)" stroke="#F59E0B" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-white">Thermal Profile (CHT &amp; Oil Temp)</h2>
            <span className="text-[11px] font-mono-num text-slate-400">°C</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={10} domain={[60, 260]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }}
                />
                <Area type="monotone" dataKey="cht" name="CHT (°C)" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.14} strokeWidth={2} isAnimationActive={false} />
                <Area type="monotone" dataKey="oilTemp" name="Oil Temp (°C)" stroke="#10B981" fill="#10B981" fillOpacity={0.08} strokeWidth={1.8} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-white">Oil Pressure &amp; Fuel Flow</h2>
            <span className="text-[11px] font-mono-num text-slate-400">bar · L/h</span>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="#172238" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis yAxisId="left" stroke="#10B981" fontSize={10} domain={[0, 6]} />
                <YAxis yAxisId="right" orientation="right" stroke="#38BDF8" fontSize={10} domain={[0, 38]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }}
                />
                <Line yAxisId="left" type="monotone" dataKey="oilPressure" name="Oil Press (bar)" stroke="#10B981" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="fuelFlow" name="Fuel Flow (L/h)" stroke="#38BDF8" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Alerts Feed */}
        <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-white">Recent Anomaly Events</h2>
            <button
              onClick={() => setActivePage('fault-detection')}
              className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="flex-1 overflow-y-auto max-h-52 divide-y divide-[#1B2740]">
            {snapshot.latestAnomalies.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No anomalies detected. Engine running inside normal synthetic envelope.
              </div>
            ) : (
              snapshot.latestAnomalies.slice(0, 6).map((a) => (
                <div key={a.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 font-mono-num">
                    <span
                      className={
                        a.severity === 'CRITICAL'
                          ? 'text-red-400 font-semibold'
                          : a.severity === 'HIGH'
                            ? 'text-amber-400 font-semibold'
                            : 'text-cyan-300'
                      }
                    >
                      {a.severity} · {a.method.replaceAll('_', ' ')}
                    </span>
                    <span className="text-slate-500">{formatTime(a.timestamp)}</span>
                  </div>
                  <p className="mt-1 text-slate-300 line-clamp-2">{a.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
