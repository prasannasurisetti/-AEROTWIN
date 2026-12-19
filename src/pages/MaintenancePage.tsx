import React, { useEffect, useState } from 'react';
import { Printer, Send, Sparkles } from 'lucide-react';
import {
  MaintenanceAdvisory,
  MaintenanceRecord,
  MaintenanceStatus,
} from '../../shared/types.ts';
import { useAeroTwin } from '../context/AeroTwinContext.tsx';

const QUICK_PROMPTS = [
  'What is the current engine condition?',
  'Why was this anomaly detected?',
  'Explain the RUL prediction.',
  'Which parameters are degrading?',
  'Summarize the last mission.',
];

export const MaintenancePage: React.FC = () => {
  const {
    snapshot,
    generateAdvisory,
    askAssistant,
    updateMaintenanceStatus,
    chatHistory,
    setChatHistory,
  } = useAeroTwin();

  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [advisories, setAdvisories] = useState<MaintenanceAdvisory[]>([]);
  const [generating, setGenerating] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const loadMaintenance = async () => {
    try {
      const res = await fetch('/api/maintenance');
      if (res.ok) {
        const data = (await res.json()) as {
          records: MaintenanceRecord[];
          advisories: MaintenanceAdvisory[];
        };
        setRecords(data.records);
        setAdvisories(data.advisories);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadMaintenance();
  }, [snapshot?.activeMaintenanceCount, snapshot?.latestAdvisories.length]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await generateAdvisory();
      await loadMaintenance();
    } finally {
      setGenerating(false);
    }
  };

  const handleAsk = async (text?: string) => {
    const q = (text ?? question).trim();
    if (!q || asking) return;
    setQuestion('');
    setChatHistory((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: q, timestamp: new Date().toISOString() },
    ]);
    setAsking(true);
    try {
      const res = await askAssistant(q);
      setChatHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          timestamp: new Date().toISOString(),
          source: res.source,
        },
      ]);
    } catch {
      setChatHistory((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: 'Unable to reach maintenance advisory service.',
          timestamp: new Date().toISOString(),
          source: 'DETERMINISTIC_FALLBACK',
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleStatusChange = async (id: string, status: MaintenanceStatus) => {
    await updateMaintenanceStatus(id, status);
    await loadMaintenance();
  };

  const geminiAvailable = snapshot?.config.geminiConfigured ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono-num text-cyan-400">
            DECISION-SUPPORT MAINTENANCE · {geminiAvailable ? 'GEMINI API READY' : 'RULE-BASED FALLBACK ACTIVE'}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Maintenance Management &amp; AI Advisory
          </h1>
        </div>
        <div className="no-print flex items-center gap-2">
          <button
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {generating ? 'Generating...' : 'Generate AI Advisory'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#273759] text-slate-200 hover:bg-[#12203A] rounded-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
        </div>
      </div>

      <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg px-4 py-2.5 text-xs text-slate-300">
        Important: All maintenance advisories and inspection items represent predictive decision-support information
        derived from synthetic telemetry — not certified aircraft airworthiness directives.
      </div>

      {/* Interactive AI Assistant Panel + Advisories History */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="no-print xl:col-span-5 bg-[#0C1322] border border-[#1B2740] rounded-lg flex flex-col h-[470px]">
          <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">AI Propulsion Advisor</h2>
            <span className="text-[11px] font-mono-num text-cyan-400">
              {geminiAvailable ? 'Gemini API' : 'Deterministic Fallback'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatHistory.map((m) => (
              <div
                key={m.id}
                className={`text-xs leading-relaxed p-3 rounded-lg ${
                  m.role === 'user'
                    ? 'bg-[#12203A] text-white ml-8'
                    : 'bg-[#070C17] border border-[#1B2740] text-slate-200 mr-4'
                }`}
              >
                <p>{m.content}</p>
                {m.role === 'assistant' && m.source && (
                  <div className="mt-1.5 text-[10px] font-mono-num text-slate-500">
                    Source: {m.source === 'GEMINI_AI' ? 'Gemini AI (gemini-helium)' : 'Deterministic Rule-Based Fallback'}
                  </div>
                )}
              </div>
            ))}
            {asking && (
              <div className="text-xs text-cyan-400 font-mono-num">Analyzing live Digital Twin context...</div>
            )}
          </div>

          <div className="px-4 py-2 border-t border-[#1B2740] flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => void handleAsk(p)}
                className="text-[11px] px-2.5 py-1 bg-[#070C17] border border-[#1B2740] text-slate-300 hover:border-cyan-500/60 hover:text-cyan-200 rounded cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="p-3 border-t border-[#1B2740] flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about anomalies, RUL, or mission..."
              className="flex-1 px-3 py-2 bg-[#070C17] border border-[#1B2740] rounded-md text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              aria-label="Send question"
              className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:bg-[#12203A] disabled:text-slate-500 text-slate-950 rounded-md cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Maintenance Advisory Feed */}
        <div className="print-surface xl:col-span-7 bg-[#0C1322] border border-[#1B2740] rounded-lg flex flex-col max-h-[470px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Advisory History</h2>
            <span className="text-[11px] font-mono-num text-slate-400">{advisories.length} advisory item(s)</span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#1B2740]">
            {advisories.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No advisories generated yet. Click &ldquo;Generate AI Advisory&rdquo; to evaluate current engine telemetry.
              </div>
            ) : (
              advisories.map((adv) => (
                <div key={adv.id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num">
                    <span
                      className={
                        adv.severity === 'CRITICAL'
                          ? 'text-red-400 font-semibold'
                          : adv.severity === 'HIGH'
                            ? 'text-amber-400 font-semibold'
                            : 'text-cyan-400 font-semibold'
                      }
                    >
                      {adv.severity} · {adv.affectedSubsystem}
                    </span>
                    <span className="text-slate-500">
                      {adv.source === 'GEMINI_AI' ? 'Gemini AI' : 'Rule-based'} ·{' '}
                      {new Date(adv.timestamp).toLocaleTimeString([], { hour12: false })}
                    </span>
                  </div>
                  <h3 className="text-sm font-display font-semibold text-white">{adv.title}</h3>
                  <p className="text-slate-300 leading-relaxed">{adv.explanation}</p>
                  <div className="text-cyan-200/90">
                    <strong>Recommended Check:</strong> {adv.recommendedInspection}
                  </div>
                  <div className="text-[11px] text-slate-400">{adv.uncertaintyNote}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Maintenance Records Table */}
      <div className="print-surface bg-[#0C1322] border border-[#1B2740] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2740] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-white">Inspection &amp; Maintenance Queue</h2>
          <span className="text-xs font-mono-num text-slate-400">{records.length} record(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#070C17] text-slate-400 border-b border-[#1B2740] font-mono-num">
              <tr>
                <th className="py-2.5 px-4">Item</th>
                <th className="py-2.5 px-3">Subsystem</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Recommended Check</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2740]">
              {records.map((rec) => (
                <tr key={rec.id} className="hover:bg-[#111B30]">
                  <td className="py-3 px-4">
                    <div className="font-medium text-white">{rec.title}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">
                      {rec.id} · Mission {rec.missionId}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-300">{rec.subsystem}</td>
                  <td
                    className={`py-3 px-3 font-mono-num font-semibold ${
                      rec.priority === 'CRITICAL'
                        ? 'text-red-400'
                        : rec.priority === 'HIGH'
                          ? 'text-amber-400'
                          : rec.priority === 'MEDIUM'
                            ? 'text-cyan-400'
                            : 'text-slate-400'
                    }`}
                  >
                    {rec.priority}
                  </td>
                  <td className="py-3 px-3 text-slate-300 max-w-md">{rec.recommendedAction}</td>
                  <td className="py-3 px-4">
                    <select
                      value={rec.status}
                      onChange={(e) => void handleStatusChange(rec.id, e.target.value as MaintenanceStatus)}
                      className="px-2.5 py-1.5 bg-[#070C17] border border-[#273759] rounded text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                    >
                      <option value={MaintenanceStatus.PENDING}>Pending</option>
                      <option value={MaintenanceStatus.UNDER_INSPECTION}>Under Inspection</option>
                      <option value={MaintenanceStatus.COMPLETED}>Completed</option>
                    </select>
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
