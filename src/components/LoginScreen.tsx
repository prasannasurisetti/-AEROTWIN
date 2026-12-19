import React, { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

const HERO_IMG = '/src/assets/images/aerotwin_engine_hero_1797656566982.jpg';

export const LoginScreen: React.FC = () => {
  const { login } = useAeroTwin();
  const [name, setName] = useState('Dr. Elena Vasquez');
  const [role, setRole] = useState('Propulsion Systems Lead');
  const [imgError, setImgError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(role.trim() || 'Propulsion Systems Lead', name.trim() || 'Flight Test Engineer');
  };

  return (
    <div className="min-h-screen bg-[#060A13] text-slate-100 grid lg:grid-cols-12">
      {/* Left visual showcase panel */}
      <div className="relative lg:col-span-7 flex flex-col justify-between p-8 lg:p-12 overflow-hidden border-b lg:border-b-0 lg:border-r border-[#1B2740]">
        {!imgError ? (
          <img
            src={HERO_IMG}
            alt="Four-cylinder horizontally opposed aero piston engine cutaway on a titanium test stand"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B162C] via-[#060A13] to-[#082032]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#060A13] via-[#060A13]/65 to-[#060A13]/40" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-md border border-cyan-400/50 bg-[#0C1322]/90 flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              <rect x="6.5" y="6.5" width="11" height="11" rx="2" strokeOpacity="0.6" />
            </svg>
          </div>
          <span className="font-display text-xl font-bold tracking-wide text-white">AeroTwin</span>
        </div>

        <div className="relative z-10 max-w-xl mt-16 lg:mt-0">
          <p className="text-xs font-mono-num text-cyan-400 mb-3">
            SHORE Hackathon 2026 · Problem CH-47 · Synthetic Simulation Prototype
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-white [text-wrap:balance]">
            Intelligent Aero Engine Health Monitoring &amp; Predictive Maintenance
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
            Cloud–edge synchronized Digital Twin platform combining physics-informed residual tracking,
            Isolation Forest anomaly detection, Random Forest RUL estimation, and grounded AI advisories.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-6 pt-6 border-t border-[#1B2740]/90 text-xs">
            <div>
              <div className="font-mono-num text-lg font-semibold text-white">4-Cyl Boxer</div>
              <div className="text-slate-400 mt-0.5">Synthetic engine model</div>
            </div>
            <div>
              <div className="font-mono-num text-lg font-semibold text-cyan-400">Edge + Cloud</div>
              <div className="text-slate-400 mt-0.5">Offline buffering &amp; sync</div>
            </div>
            <div>
              <div className="font-mono-num text-lg font-semibold text-white">ML + Gemini</div>
              <div className="text-slate-400 mt-0.5">Explainable diagnostics</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right demo access panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-12 bg-[#060A13]">
        <div className="w-full max-w-sm">
          <h2 className="font-display text-2xl font-semibold text-white">Operator Access</h2>
          <p className="mt-2 text-sm text-slate-400">
            Launch the live monitoring console with simulated AT-Boxer-4 engine telemetry.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="op-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Operator Name
              </label>
              <input
                id="op-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#0C1322] border border-[#1B2740] rounded-md text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label htmlFor="op-role" className="block text-xs font-medium text-slate-300 mb-1.5">
                Console Role
              </label>
              <select
                id="op-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#0C1322] border border-[#1B2740] rounded-md text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value="Propulsion Systems Lead">Propulsion Systems Lead</option>
                <option value="Flight Test Engineer">Flight Test Engineer</option>
                <option value="Maintenance Planner">Maintenance Planner</option>
                <option value="Hackathon Judge (Demo Access)">Hackathon Judge (Demo Access)</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm rounded-md transition-colors cursor-pointer"
            >
              Enter Mission Console
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-[#1B2740] flex items-start gap-2.5 text-xs text-slate-400 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>
              Notice: AeroTwin runs exclusively on synthetic telemetry generated for demonstration and research.
              It is not connected to an actual aircraft engine or certified for airworthiness decisions.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
