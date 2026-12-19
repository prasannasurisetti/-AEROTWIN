import React from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  status?: 'normal' | 'warning' | 'critical' | 'neutral';
  statusText?: string;
  delta?: string;
  sublabel?: string;
  onClick?: () => void;
}

const TONE_MAP = {
  normal: {
    text: 'text-emerald-400',
    border: 'border-[#1B2740] hover:border-emerald-500/40',
    glyph: '●',
  },
  warning: {
    text: 'text-amber-400',
    border: 'border-amber-500/40 hover:border-amber-400/60',
    glyph: '▲',
  },
  critical: {
    text: 'text-red-400',
    border: 'border-red-500/50 hover:border-red-400/70',
    glyph: '✖',
  },
  neutral: {
    text: 'text-cyan-400',
    border: 'border-[#1B2740] hover:border-cyan-500/40',
    glyph: '·',
  },
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  unit,
  status = 'neutral',
  statusText,
  delta,
  sublabel,
  onClick,
}) => {
  const tone = TONE_MAP[status];
  const interactive = Boolean(onClick);

  return (
    <div
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? (e) => e.key === 'Enter' && onClick?.() : undefined}
      className={`bg-[#0C1322] border ${tone.border} rounded-lg p-4 transition-colors duration-150 ${
        interactive ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs font-medium text-slate-400 tracking-wide truncate">{label}</span>
        {statusText && (
          <span className={`text-[11px] font-mono-num whitespace-nowrap shrink-0 ${tone.text}`}>
            {tone.glyph} {statusText}
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-1.5 min-w-0">
        <span className="text-2xl font-mono-num font-semibold text-slate-50 tracking-tight truncate">
          {value}
        </span>
        {unit && <span className="text-xs font-mono-num text-slate-400 shrink-0">{unit}</span>}
      </div>

      {(delta || sublabel) && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400">
          <span className="truncate">{sublabel}</span>
          {delta && <span className="text-cyan-300/90 whitespace-nowrap shrink-0">{delta}</span>}
        </div>
      )}
    </div>
  );
};
