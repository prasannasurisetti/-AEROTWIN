import React from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Cpu,
  Gauge,
  History,
  LayoutDashboard,
  PlayCircle,
  Settings,
  ShieldAlert,
  TrendingDown,
  Wrench,
  X,
} from 'lucide-react';
import { NavPage } from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'telemetry', label: 'Live Telemetry', icon: Activity },
  { id: 'digital-twin', label: 'Digital Twin', icon: Box },
  { id: 'edge-cloud', label: 'Edge & Cloud', icon: Cpu },
  { id: 'fault-detection', label: 'AI Fault Detection', icon: ShieldAlert },
  { id: 'rul-prediction', label: 'RUL Prediction', icon: TrendingDown },
  { id: 'mission-simulator', label: 'Mission Simulator', icon: Gauge },
  { id: 'mission-replay', label: 'Mission Replay', icon: History },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { activePage, setActivePage, startDemo, snapshot } = useAeroTwin();
  const demoRunning = Boolean(snapshot?.demo.active);

  const handleSelect = (id: NavPage) => {
    setActivePage(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#090F1D] border-r border-[#1B2740]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#1B2740] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded border border-cyan-500/50 bg-[#0D1729] flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              <rect x="6.5" y="6.5" width="11" height="11" rx="2" strokeOpacity="0.6" />
            </svg>
          </div>
          <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap">
            AeroTwin
          </span>
        </div>
        <button
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#12203A] text-cyan-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#0E1729]'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
              {item.id === 'maintenance' && (snapshot?.activeMaintenanceCount ?? 0) > 0 && (
                <span className="ml-auto text-[11px] font-mono-num text-amber-400">
                  {snapshot?.activeMaintenanceCount}
                </span>
              )}
              {item.id === 'edge-cloud' && snapshot?.edgeStatus && !snapshot.edgeStatus.isOnline && (
                <span className="ml-auto text-[11px] font-mono-num text-amber-400">
                  {snapshot.edgeStatus.bufferSize}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom demo CTA & synthetic disclosure */}
      <div className="p-4 border-t border-[#1B2740] shrink-0 space-y-3">
        <button
          onClick={() => {
            onCloseMobile();
            setActivePage('overview');
            void startDemo();
          }}
          disabled={demoRunning}
          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            demoRunning
              ? 'bg-[#12203A] text-cyan-300 border border-cyan-500/40 cursor-not-allowed'
              : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
          }`}
        >
          <PlayCircle className="w-4 h-4" />
          {demoRunning ? 'Demo Running...' : 'START DEMO'}
        </button>

        <div className="text-[11px] text-slate-500 leading-snug">
          Data source: <span className="text-slate-300 font-mono-num">SIMULATED</span>
          <br />
          SHORE Hackathon 2026 · CH-47
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
};
