import React, { useState, useRef, useEffect } from 'react';
import { Bell, LogOut, Menu } from 'lucide-react';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileMenu }) => {
  const { user, logout, wsConnected, snapshot, setActivePage } = useAeroTwin();
  const [notifOpen, setNotifOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const edgeOnline = snapshot?.edgeStatus.isOnline ?? true;
  const bufferSize = snapshot?.edgeStatus.bufferSize ?? 0;
  const missionName = snapshot?.activeMission?.name ?? 'Idle';
  const anomalies = snapshot?.latestAnomalies.slice(0, 6) ?? [];

  return (
    <header className="no-print sticky top-0 z-30 h-16 bg-[#090F1D]/95 backdrop-blur border-b border-[#1B2740] px-4 lg:px-6 flex items-center justify-between gap-4">
      {/* Left: mobile menu + connection telemetry */}
      <div className="flex items-center gap-4 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 text-slate-300 hover:text-white cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 text-xs font-mono-num min-w-0 overflow-hidden">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-slate-200">
            <span
              className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-red-400'}`}
              aria-hidden="true"
            />
            {wsConnected ? 'WS Connected' : 'Reconnecting'}
          </span>

          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>

          <button
            onClick={() => setActivePage('edge-cloud')}
            className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:text-white transition-colors cursor-pointer"
          >
            <span className={edgeOnline ? 'text-cyan-400' : 'text-amber-400'}>
              Edge {snapshot?.edgeStatus.nodeId ? 'Active' : 'Standby'}
            </span>
            <span className="text-slate-600">/</span>
            <span className={edgeOnline ? 'text-emerald-400' : 'text-amber-400'}>
              {edgeOnline ? 'Cloud Synced' : `Cloud Offline (${bufferSize} buffered)`}
            </span>
          </button>

          <span className="text-slate-600 hidden xl:inline" aria-hidden="true">
            ·
          </span>

          <span className="hidden xl:inline text-slate-400 truncate max-w-[220px]">
            Mission: <span className="text-slate-200">{missionName}</span>
          </span>
        </div>
      </div>

      {/* Right: notifications + user profile */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Toggle recent alerts"
            className="relative p-2 text-slate-300 hover:text-white hover:bg-[#12203A] rounded-md transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {anomalies.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-[#0C1322] border border-[#273759] rounded-lg shadow-2xl overflow-hidden z-40">
              <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Recent Alerts</span>
                <button
                  onClick={() => {
                    setNotifOpen(false);
                    setActivePage('fault-detection');
                  }}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#1B2740]">
                {anomalies.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400">No anomaly alerts recorded.</div>
                ) : (
                  anomalies.map((a) => (
                    <div key={a.id} className="p-3 text-xs hover:bg-[#111B30] transition-colors">
                      <div className="flex items-center justify-between gap-2 font-mono-num">
                        <span
                          className={
                            a.severity === 'CRITICAL'
                              ? 'text-red-400 font-semibold'
                              : a.severity === 'HIGH'
                                ? 'text-amber-400 font-semibold'
                                : 'text-cyan-400'
                          }
                        >
                          {a.severity} · {a.method.replaceAll('_', ' ')}
                        </span>
                        <span className="text-slate-500">
                          {new Date(a.timestamp).toLocaleTimeString([], { hour12: false })}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-300 leading-snug">{a.affectedSensor}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="h-6 w-px bg-[#1B2740] hidden sm:block" />

        <div className="flex items-center gap-2.5">
          {!imgError && user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-8 h-8 rounded-full object-cover border border-[#273759]"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#12203A] border border-[#273759] flex items-center justify-center text-xs font-semibold text-cyan-300">
              EV
            </div>
          )}
          <div className="hidden md:block leading-tight">
            <div className="text-xs font-medium text-slate-100 whitespace-nowrap">{user?.name}</div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap">{user?.role}</div>
          </div>
          <button
            onClick={logout}
            title="Switch Operator"
            aria-label="Log out"
            className="p-2 text-slate-400 hover:text-white hover:bg-[#12203A] rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
