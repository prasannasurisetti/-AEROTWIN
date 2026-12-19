import React, { useEffect, useState } from 'react';
import { DigitalTwinState } from '../../shared/types.ts';

interface EngineSchematicProps {
  twin: DigitalTwinState | null;
  viewMode: 'PHYSICAL' | 'VIRTUAL';
  selectedPart: string | null;
  onSelectPart: (part: string) => void;
}

function heatColor(temp: number, warn: number, crit: number): string {
  if (!Number.isFinite(temp)) return '#64748B';
  if (temp >= crit) return '#EF4444';
  if (temp >= warn) return '#F59E0B';
  return '#06B6D4';
}

function oilColor(pressure: number): string {
  if (!Number.isFinite(pressure)) return '#64748B';
  if (pressure <= 1.7) return '#EF4444';
  if (pressure <= 2.3) return '#F59E0B';
  return '#10B981';
}

function vibColor(vib: number): string {
  if (!Number.isFinite(vib)) return '#64748B';
  if (vib >= 7.0) return '#EF4444';
  if (vib >= 4.5) return '#F59E0B';
  return '#3B82F6';
}

/**
 * Original interactive animated SVG schematic cutaway of a 4-cylinder horizontally opposed
 * aero piston engine synchronized to live Physical Telemetry or Virtual Digital Twin expected state.
 */
export const EngineSchematic: React.FC<EngineSchematicProps> = ({
  twin,
  viewMode,
  selectedPart,
  onSelectPart,
}) => {
  const [phase, setPhase] = useState(0);

  const isVirtual = viewMode === 'VIRTUAL';
  const rpm = isVirtual ? (twin?.expected.rpm ?? 4000) : (twin?.physical.rpm ?? 4000);
  const cht = isVirtual ? (twin?.expected.cht ?? 165) : (twin?.physical.cht ?? 165);
  const egt = isVirtual ? (twin?.expected.egt ?? 710) : (twin?.physical.egt ?? 710);
  const oilP = isVirtual ? (twin?.expected.oilPressure ?? 3.8) : (twin?.physical.oilPressure ?? 3.8);
  const oilT = isVirtual ? (twin?.expected.oilTemp ?? 88) : (twin?.physical.oilTemp ?? 88);
  const vib = isVirtual ? (twin?.expected.vibration ?? 1.9) : (twin?.physical.vibration ?? 1.9);
  const fuel = isVirtual ? (twin?.expected.fuelFlow ?? 18.5) : (twin?.physical.fuelFlow ?? 18.5);
  const altV = isVirtual ? (twin?.expected.alternatorVoltage ?? 14.1) : (twin?.physical.alternatorVoltage ?? 14.1);

  useEffect(() => {
    let frameId = 0;
    let last = performance.now();
    const safeRpm = Number.isFinite(rpm) ? Math.max(400, Math.min(6200, rpm)) : 0;

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      // Visually legible scaled angular velocity
      const omega = (safeRpm / 550) * Math.PI;
      setPhase((prev) => (prev + dt * omega) % (Math.PI * 2));
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [rpm]);

  const cylTone = heatColor(cht, 195, 215);
  const exhTone = heatColor(egt, 810, 860);
  const lubeTone = oilColor(oilP);
  const mechTone = vibColor(vib);

  const strokeAmp = 14;
  const p1 = Math.sin(phase) * strokeAmp; // left front
  const p2 = Math.sin(phase + Math.PI) * strokeAmp; // right front
  const p3 = Math.sin(phase + Math.PI) * strokeAmp; // left rear
  const p4 = Math.sin(phase) * strokeAmp; // right rear

  const vibPx = !isVirtual && Number.isFinite(vib) && vib > 2.2 ? Math.min(3.5, (vib - 2.0) * 0.48) : 0;
  const vibDuration = `${Math.max(0.08, 0.25 - vibPx * 0.03)}s`;

  const ringClass = (part: string) =>
    selectedPart === part ? 'stroke-white stroke-[2.2]' : 'stroke-transparent hover:stroke-cyan-400/70';

  return (
    <div className="relative bg-[#070C17] border border-[#1B2740] rounded-lg overflow-hidden p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs font-mono-num">
        <div className="flex items-center gap-2">
          <span className={isVirtual ? 'text-cyan-400 font-semibold' : 'text-blue-400 font-semibold'}>
            {isVirtual ? 'VIRTUAL DIGITAL TWIN STATE (EXPECTED)' : 'PHYSICAL TELEMETRY STATE (ACTUAL)'}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">Click any subsystem to inspect residuals</span>
        </div>
        <div className="text-slate-400">
          {Number.isFinite(rpm) ? `${Math.round(rpm)} RPM` : 'SENSOR NaN'} · Crank Phase {Math.round((phase * 180) / Math.PI)}°
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 820 390"
          className="w-full h-auto max-h-[380px] select-none motion-safe-animate"
          style={
            vibPx > 0
              ? ({
                  '--vib-amp': `${vibPx.toFixed(2)}px`,
                  animation: `engineVib ${vibDuration} infinite linear`,
                } as React.CSSProperties)
              : undefined
          }
          role="img"
          aria-label="Interactive four-cylinder horizontally opposed aero piston engine schematic"
        >
          <defs>
            <pattern id="gridMinor" width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#131E33" strokeWidth="0.8" />
            </pattern>
            <radialGradient id="cylGlow" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor={cylTone} stopOpacity={isVirtual ? 0.28 : 0.45} />
              <stop offset="100%" stopColor={cylTone} stopOpacity="0.02" />
            </radialGradient>
            <radialGradient id="exhGlow" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor={exhTone} stopOpacity="0.4" />
              <stop offset="100%" stopColor={exhTone} stopOpacity="0.05" />
            </radialGradient>
          </defs>

          <rect x="0" y="0" width="820" height="390" fill="url(#gridMinor)" />

          {/* Exhaust manifold pipes (Left & Right banks) */}
          <g
            onClick={() => onSelectPart('exhaust')}
            className="cursor-pointer transition-opacity"
          >
            <path
              d="M 160 120 L 118 120 Q 98 120 98 140 L 98 250 Q 98 270 118 270 L 160 270"
              fill="none"
              stroke={exhTone}
              strokeWidth="12"
              strokeLinecap="round"
              strokeOpacity="0.28"
            />
            <path
              d="M 160 120 L 118 120 Q 98 120 98 140 L 98 250 Q 98 270 118 270 L 160 270"
              fill="none"
              stroke={exhTone}
              strokeWidth="3.5"
              strokeDasharray={isVirtual ? '6 5' : undefined}
              strokeLinecap="round"
            />
            <path
              d="M 660 120 L 702 120 Q 722 120 722 140 L 722 250 Q 722 270 702 270 L 660 270"
              fill="none"
              stroke={exhTone}
              strokeWidth="12"
              strokeLinecap="round"
              strokeOpacity="0.28"
            />
            <path
              d="M 660 120 L 702 120 Q 722 120 722 140 L 722 250 Q 722 270 702 270 L 660 270"
              fill="none"
              stroke={exhTone}
              strokeWidth="3.5"
              strokeDasharray={isVirtual ? '6 5' : undefined}
              strokeLinecap="round"
            />
          </g>

          {/* Left Bank Cylinders (1 & 3) */}
          {[
            { id: 'CYL-1', y: 92, pistonOffset: p1 },
            { id: 'CYL-3', y: 212, pistonOffset: p3 },
          ].map((cyl) => (
            <g
              key={cyl.id}
              onClick={() => onSelectPart('cylinders')}
              className="cursor-pointer"
            >
              {/* Cylinder housing & cooling fins */}
              <rect
                x="162"
                y={cyl.y}
                width="178"
                height="86"
                rx="6"
                fill="url(#cylGlow)"
                stroke={cylTone}
                strokeWidth={isVirtual ? '1.6' : '2'}
                strokeDasharray={isVirtual ? '5 4' : undefined}
              />
              {[0, 1, 2, 3, 4].map((fin) => (
                <line
                  key={fin}
                  x1={182 + fin * 16}
                  y1={cyl.y - 6}
                  x2={182 + fin * 16}
                  y2={cyl.y + 92}
                  stroke={cylTone}
                  strokeWidth="1"
                  strokeOpacity="0.35"
                />
              ))}
              {/* Combustion chamber pulse */}
              <rect
                x="169"
                y={cyl.y + 12}
                width={Math.max(18, 42 + cyl.pistonOffset)}
                height="62"
                rx="3"
                fill={cylTone}
                fillOpacity={0.14 + Math.max(0, -cyl.pistonOffset / 30)}
              />
              {/* Piston head */}
              <rect
                x={222 + cyl.pistonOffset}
                y={cyl.y + 14}
                width="26"
                height="58"
                rx="3"
                fill="#1E293B"
                stroke="#94A3B8"
                strokeWidth="1.6"
              />
              {/* Connecting rod */}
              <line
                x1={248 + cyl.pistonOffset}
                y1={cyl.y + 43}
                x2="395"
                y2={cyl.y + 43}
                stroke="#CBD5E1"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <circle cx={238 + cyl.pistonOffset} cy={cyl.y + 43} r="4" fill={cylTone} />
              <text x="174" y={cyl.y + 78} fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono">
                {cyl.id}
              </text>
              <rect
                x="159"
                y={cyl.y - 3}
                width="184"
                height="92"
                rx="8"
                fill="none"
                className={ringClass('cylinders')}
              />
            </g>
          ))}

          {/* Right Bank Cylinders (2 & 4) */}
          {[
            { id: 'CYL-2', y: 92, pistonOffset: p2 },
            { id: 'CYL-4', y: 212, pistonOffset: p4 },
          ].map((cyl) => (
            <g
              key={cyl.id}
              onClick={() => onSelectPart('cylinders')}
              className="cursor-pointer"
            >
              <rect
                x="480"
                y={cyl.y}
                width="178"
                height="86"
                rx="6"
                fill="url(#cylGlow)"
                stroke={cylTone}
                strokeWidth={isVirtual ? '1.6' : '2'}
                strokeDasharray={isVirtual ? '5 4' : undefined}
              />
              {[0, 1, 2, 3, 4].map((fin) => (
                <line
                  key={fin}
                  x1={566 + fin * 16}
                  y1={cyl.y - 6}
                  x2={566 + fin * 16}
                  y2={cyl.y + 92}
                  stroke={cylTone}
                  strokeWidth="1"
                  strokeOpacity="0.35"
                />
              ))}
              <rect
                x={611 - Math.max(18, 42 - cyl.pistonOffset)}
                y={cyl.y + 12}
                width={Math.max(18, 42 - cyl.pistonOffset)}
                height="62"
                rx="3"
                fill={cylTone}
                fillOpacity={0.14 + Math.max(0, cyl.pistonOffset / 30)}
              />
              <rect
                x={572 + cyl.pistonOffset}
                y={cyl.y + 14}
                width="26"
                height="58"
                rx="3"
                fill="#1E293B"
                stroke="#94A3B8"
                strokeWidth="1.6"
              />
              <line
                x1={572 + cyl.pistonOffset}
                y1={cyl.y + 43}
                x2="425"
                y2={cyl.y + 43}
                stroke="#CBD5E1"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <circle cx={582 + cyl.pistonOffset} cy={cyl.y + 43} r="4" fill={cylTone} />
              <text x="615" y={cyl.y + 78} fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono">
                {cyl.id}
              </text>
              <rect
                x="477"
                y={cyl.y - 3}
                width="184"
                height="92"
                rx="8"
                fill="none"
                className={ringClass('cylinders')}
              />
            </g>
          ))}

          {/* Central Crankcase & Lubrication Sump */}
          <g onClick={() => onSelectPart('crankcase')} className="cursor-pointer">
            <rect
              x="342"
              y="72"
              width="136"
              height="246"
              rx="10"
              fill="#0E1729"
              stroke={mechTone}
              strokeWidth={isVirtual ? '1.6' : '2.2'}
              strokeDasharray={isVirtual ? '6 4' : undefined}
            />
            {/* Crankshaft centerline */}
            <line x1="410" y1="62" x2="410" y2="330" stroke="#475569" strokeWidth="10" strokeLinecap="round" />
            <circle cx="410" cy="135" r="14" fill="#1E293B" stroke={mechTone} strokeWidth="2.5" />
            <circle cx="410" cy="255" r="14" fill="#1E293B" stroke={mechTone} strokeWidth="2.5" />
            {/* Oil lubrication channels */}
            <path
              d="M 358 308 L 358 92 M 462 308 L 462 92"
              stroke={lubeTone}
              strokeWidth="2.5"
              strokeDasharray="6 6"
            />
            <text x="410" y="199" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono">
              CRANKSHAFT
            </text>
            <rect
              x="338"
              y="68"
              width="144"
              height="254"
              rx="12"
              fill="none"
              className={ringClass('crankcase')}
            />
          </g>

          {/* Propeller Hub Assembly (Top / Front) */}
          <g onClick={() => onSelectPart('crankcase')} className="cursor-pointer">
            <line
              x1={410 - Math.cos(phase * 0.5) * 92}
              y1="38"
              x2={410 + Math.cos(phase * 0.5) * 92}
              y2="38"
              stroke="#38BDF8"
              strokeWidth="7"
              strokeLinecap="round"
              strokeOpacity="0.85"
            />
            <circle cx="410" cy="38" r="14" fill="#0F172A" stroke="#06B6D4" strokeWidth="2.5" />
            <circle cx="410" cy="38" r="5" fill="#06B6D4" />
          </g>

          {/* Oil Cooler & Sump (Bottom) */}
          <g onClick={() => onSelectPart('lubrication')} className="cursor-pointer">
            <rect
              x="356"
              y="330"
              width="108"
              height="38"
              rx="6"
              fill="#0B1628"
              stroke={lubeTone}
              strokeWidth="2"
            />
            <text x="410" y="347" textAnchor="middle" fill={lubeTone} fontSize="10" fontFamily="JetBrains Mono" fontWeight="600">
              OIL SUMP
            </text>
            <text x="410" y="361" textAnchor="middle" fill="#CBD5E1" fontSize="10" fontFamily="JetBrains Mono">
              {Number.isFinite(oilP) ? oilP.toFixed(2) : 'NaN'} bar · {Number.isFinite(oilT) ? oilT.toFixed(1) : 'NaN'}°C
            </text>
            <rect
              x="352"
              y="326"
              width="116"
              height="46"
              rx="8"
              fill="none"
              className={ringClass('lubrication')}
            />
          </g>

          {/* Live Sensor Callout Labels */}
          <g fontFamily="JetBrains Mono" fontSize="11">
            <rect x="14" y="20" width="136" height="44" rx="5" fill="#0C1322" stroke="#1B2740" />
            <text x="24" y="38" fill="#94A3B8" fontSize="9.5">CHT (THERMAL)</text>
            <text x="24" y="55" fill={cylTone} fontWeight="600">
              {Number.isFinite(cht) ? `${cht.toFixed(1)} °C` : 'MISSING'}
            </text>

            <rect x="14" y="324" width="136" height="44" rx="5" fill="#0C1322" stroke="#1B2740" />
            <text x="24" y="342" fill="#94A3B8" fontSize="9.5">EGT (EXHAUST)</text>
            <text x="24" y="359" fill={exhTone} fontWeight="600">
              {Number.isFinite(egt) ? `${egt.toFixed(1)} °C` : 'MISSING'}
            </text>

            <rect x="670" y="20" width="136" height="44" rx="5" fill="#0C1322" stroke="#1B2740" />
            <text x="680" y="38" fill="#94A3B8" fontSize="9.5">VIBRATION RMS</text>
            <text x="680" y="55" fill={mechTone} fontWeight="600">
              {Number.isFinite(vib) ? `${vib.toFixed(2)} mm/s` : 'MISSING'}
            </text>

            <rect x="670" y="324" width="136" height="44" rx="5" fill="#0C1322" stroke="#1B2740" />
            <text x="680" y="342" fill="#94A3B8" fontSize="9.5">FUEL / ALT BUS</text>
            <text x="680" y="359" fill="#38BDF8" fontWeight="600">
              {Number.isFinite(fuel) ? `${fuel.toFixed(1)} L/h` : 'NaN'} · {altV.toFixed(1)}V
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
