import React, { useState } from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';
import { EngineSchematic } from '../components/EngineSchematic.tsx';

export const DigitalTwinPage: React.FC = () => {
  const { snapshot } = useAeroTwin();
  const [viewMode, setViewMode] = useState<'PHYSICAL' | 'VIRTUAL'>('PHYSICAL');
  const [selectedPart, setSelectedPart] = useState<string | null>('cylinders');

  const twin = snapshot?.digitalTwin;

  if (!twin) {
    return (
      <div className="p-8 text-sm text-slate-400 font-mono-num">
        Waiting for first Digital Twin synchronization frame...
      </div>
    );
  }

  const comparisonRows = [
    {
      label: 'RPM',
      actual: twin.physical.rpm,
      expected: twin.expected.rpm,
      residual: twin.residuals.rpm,
      norm: twin.normalizedResiduals.rpm,
      unit: 'RPM',
      dec: 0,
    },
    {
      label: 'CHT',
      actual: twin.physical.cht,
      expected: twin.expected.cht,
      residual: twin.residuals.cht,
      norm: twin.normalizedResiduals.cht,
      unit: '°C',
      dec: 1,
    },
    {
      label: 'EGT',
      actual: twin.physical.egt,
      expected: twin.expected.egt,
      residual: twin.residuals.egt,
      norm: twin.normalizedResiduals.egt,
      unit: '°C',
      dec: 1,
    },
    {
      label: 'Oil Pressure',
      actual: twin.physical.oilPressure,
      expected: twin.expected.oilPressure,
      residual: twin.residuals.oilPressure,
      norm: twin.normalizedResiduals.oilPressure,
      unit: 'bar',
      dec: 2,
    },
    {
      label: 'Oil Temp',
      actual: twin.physical.oilTemp,
      expected: twin.expected.oilTemp,
      residual: twin.residuals.oilTemp,
      norm: twin.normalizedResiduals.oilTemp,
      unit: '°C',
      dec: 1,
    },
    {
      label: 'Fuel Flow',
      actual: twin.physical.fuelFlow,
      expected: twin.expected.fuelFlow,
      residual: twin.residuals.fuelFlow,
      norm: twin.normalizedResiduals.fuelFlow,
      unit: 'L/h',
      dec: 2,
    },
    {
      label: 'Vibration RMS',
      actual: twin.physical.vibration,
      expected: twin.expected.vibration,
      residual: twin.residuals.vibration,
      norm: twin.normalizedResiduals.vibration,
      unit: 'mm/s',
      dec: 2,
    },
    {
      label: 'Alternator Bus',
      actual: twin.physical.alternatorVoltage,
      expected: twin.expected.alternatorVoltage,
      residual: twin.residuals.alternatorVoltage,
      norm: twin.normalizedResiduals.alternatorVoltage,
      unit: 'V',
      dec: 2,
    },
  ];

  const radarData = [
    { metric: 'Health', value: twin.healthScore },
    { metric: 'Thermal Margin', value: Math.max(5, 100 - twin.thermalStress) },
    { metric: 'Lubrication', value: twin.lubricationMargin },
    { metric: 'Smoothness', value: twin.mechanicalSmoothness },
    { metric: 'Sync Fidelity', value: Math.max(60, 100 - Math.min(35, twin.syncLatencyMs * 0.4)) },
  ];

  const subsystemDetails: Record<string, { title: string; summary: string }> = {
    cylinders: {
      title: 'Cylinder Bank (CHT 1–4)',
      summary: `Observed CHT ${Number.isFinite(twin.physical.cht) ? `${twin.physical.cht}°C` : 'MISSING'} vs expected ${twin.expected.cht}°C (residual ${twin.residuals.cht >= 0 ? '+' : ''}${twin.residuals.cht}°C). Thermal stress index: ${twin.thermalStress}/100.`,
    },
    exhaust: {
      title: 'Exhaust Manifold (EGT)',
      summary: `Observed EGT ${Number.isFinite(twin.physical.egt) ? `${twin.physical.egt}°C` : 'MISSING'} vs expected ${twin.expected.egt}°C (residual ${twin.residuals.egt >= 0 ? '+' : ''}${twin.residuals.egt}°C). Elevated residuals indicate combustion or cooling drift.`,
    },
    crankcase: {
      title: 'Crankshaft & Rotating Assembly',
      summary: `Observed vibration ${Number.isFinite(twin.physical.vibration) ? `${twin.physical.vibration} mm/s` : 'MISSING'} vs expected ${twin.expected.vibration} mm/s. Mechanical smoothness score: ${twin.mechanicalSmoothness}/100.`,
    },
    lubrication: {
      title: 'Oil Sump & Pressure Gallery',
      summary: `Observed oil pressure ${Number.isFinite(twin.physical.oilPressure) ? `${twin.physical.oilPressure} bar` : 'MISSING'} vs expected ${twin.expected.oilPressure} bar. Lubrication margin: ${twin.lubricationMargin}/100.`,
    },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            SIMPLIFIED EDUCATIONAL DIGITAL TWIN · LAST SYNC {new Date(twin.timestamp).toLocaleTimeString([], { hour12: false })}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">Virtual Aero Piston Engine Twin</h1>
        </div>

        {/* Physical vs Virtual Segmented View Toggle */}
        <div className="flex items-center gap-1 p-1 bg-[#0C1322] border border-[#1B2740] rounded-lg">
          <button
            onClick={() => setViewMode('PHYSICAL')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'PHYSICAL' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Physical Engine Telemetry
          </button>
          <button
            onClick={() => setViewMode('VIRTUAL')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'VIRTUAL' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Virtual Digital Twin State
          </button>
        </div>
      </div>

      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg px-4 py-2.5 text-xs text-slate-300">
        Model scope: {twin.modelNote}
      </div>

      {/* Main Engine Schematic + Health Radar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 flex flex-col gap-4">
          <EngineSchematic
            twin={twin}
            viewMode={viewMode}
            selectedPart={selectedPart}
            onSelectPart={setSelectedPart}
          />
          {selectedPart && subsystemDetails[selectedPart] && (
            <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg p-4">
              <div className="text-xs font-mono-num text-cyan-400">Selected Subsystem Inspector</div>
              <h3 className="mt-1 font-display text-base font-semibold text-white">
                {subsystemDetails[selectedPart].title}
              </h3>
              <p className="mt-1 text-sm text-slate-300">{subsystemDetails[selectedPart].summary}</p>
            </div>
          )}
        </div>

        <div className="xl:col-span-4 bg-[#0C1322] border border-[#1B2740] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-display text-sm font-semibold text-white">Subsystem Health Profile</h2>
            <span className="font-mono-num text-xs text-cyan-400">{twin.healthScore.toFixed(1)}/100</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#23324D" />
                <PolarAngleAxis dataKey="metric" stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0C1322', borderColor: '#273759', fontSize: '12px' }} />
                <Radar name="Score" dataKey="value" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.22} strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-auto pt-4 border-t border-[#1B2740] grid grid-cols-2 gap-3 text-xs font-mono-num">
            <div>
              <span className="text-slate-400 block">Thermal Stress</span>
              <span className={twin.thermalStress > 60 ? 'text-amber-400 font-semibold' : 'text-slate-100'}>
                {twin.thermalStress.toFixed(1)} / 100
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Lube Margin</span>
              <span className={twin.lubricationMargin < 65 ? 'text-red-400 font-semibold' : 'text-emerald-400'}>
                {twin.lubricationMargin.toFixed(1)} / 100
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Smoothness</span>
              <span className={twin.mechanicalSmoothness < 65 ? 'text-amber-400 font-semibold' : 'text-cyan-300'}>
                {twin.mechanicalSmoothness.toFixed(1)} / 100
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Degradation Idx</span>
              <span className="text-slate-100">{twin.degradationIndex.toFixed(3)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Actual vs Expected Residual Matrix */}
      <div className="bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2740] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-white">
            Residual Analysis (Residual = Actual − Expected)
          </h2>
          <span className="text-[11px] font-mono-num text-slate-400">
            Conditions: {twin.physical.engineLoad}% load · {twin.physical.altitude} m · {twin.physical.ambientTemp}°C ambient
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono-num text-left">
            <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740]">
              <tr>
                <th className="py-2.5 px-4">Parameter</th>
                <th className="py-2.5 px-4 text-right">Actual Sensor</th>
                <th className="py-2.5 px-4 text-right">Expected (Twin)</th>
                <th className="py-2.5 px-4 text-right">Residual</th>
                <th className="py-2.5 px-4 text-right">Normalized (σ)</th>
                <th className="py-2.5 px-4">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2740]">
              {comparisonRows.map((row) => {
                const absN = Math.abs(row.norm);
                const state = absN >= 2.2 ? 'CRITICAL' : absN >= 1.35 ? 'DRIFTING' : 'ALIGNED';
                return (
                  <tr key={row.label} className="hover:bg-[#111B30]">
                    <td className="py-2.5 px-4 font-medium text-slate-200">{row.label}</td>
                    <td className="py-2.5 px-4 text-right text-white">
                      {Number.isFinite(row.actual) ? `${row.actual.toFixed(row.dec)} ${row.unit}` : 'MISSING'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-cyan-300">
                      {row.expected.toFixed(row.dec)} {row.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-200">
                      {row.residual >= 0 ? '+' : ''}
                      {row.residual.toFixed(row.dec)} {row.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-300">{row.norm.toFixed(2)}σ</td>
                    <td
                      className={`py-2.5 px-4 font-semibold ${
                        state === 'CRITICAL'
                          ? 'text-red-400'
                          : state === 'DRIFTING'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {state}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
