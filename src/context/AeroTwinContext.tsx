import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AdvisoryChatMessage,
  LiveSystemSnapshot,
  MaintenanceAdvisory,
  MaintenanceRecord,
  MaintenanceStatus,
  MissionSummary,
  NavPage,
  SimulationScenario,
} from '../../shared/types.ts';

interface AuthUser {
  name: string;
  role: string;
  callsign: string;
  avatarUrl: string;
}

interface AeroTwinContextValue {
  user: AuthUser | null;
  login: (role?: string, name?: string) => void;
  logout: () => void;
  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  wsConnected: boolean;
  snapshot: LiveSystemSnapshot | null;
  loading: boolean;
  error: string | null;
  refreshSnapshot: () => Promise<void>;
  controlSimulator: (payload: {
    action?: 'start' | 'pause' | 'resume' | 'stop' | 'reset';
    scenario?: SimulationScenario;
    speedMs?: number;
    ambientTempC?: number;
    altitudeM?: number;
    engineLoadPct?: number;
  }) => Promise<void>;
  toggleCloudConnectivity: (online: boolean) => Promise<{ flushedCount: number; duplicatesSkipped: number }>;
  startDemo: () => Promise<void>;
  stopDemo: () => Promise<void>;
  createMission: (payload: {
    name: string;
    scenario: SimulationScenario;
    ambientTemp: number;
    altitude: number;
    load: number;
  }) => Promise<MissionSummary | null>;
  stopMission: (missionId: string) => Promise<void>;
  generateAdvisory: () => Promise<MaintenanceAdvisory | null>;
  askAssistant: (question: string) => Promise<{ answer: string; source: 'GEMINI_AI' | 'DETERMINISTIC_FALLBACK' }>;
  updateMaintenanceStatus: (id: string, status: MaintenanceStatus, notes?: string) => Promise<MaintenanceRecord | null>;
  chatHistory: AdvisoryChatMessage[];
  setChatHistory: React.Dispatch<React.SetStateAction<AdvisoryChatMessage[]>>;
  toastMessage: { text: string; tone: 'info' | 'warning' | 'error' | 'success' } | null;
  showToast: (text: string, tone?: 'info' | 'warning' | 'error' | 'success') => void;
  selectedReplayMissionId: string | null;
  setSelectedReplayMissionId: (id: string | null) => void;
}

const DEFAULT_AVATAR = '/src/assets/images/engineer_avatar_1797656567220.jpg';

const AeroTwinContext = createContext<AeroTwinContextValue | null>(null);

export const AeroTwinProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = sessionStorage.getItem('aerotwin_user');
      return saved ? (JSON.parse(saved) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [activePage, setActivePage] = useState<NavPage>('overview');
  const [wsConnected, setWsConnected] = useState(false);
  const [snapshot, setSnapshot] = useState<LiveSystemSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReplayMissionId, setSelectedReplayMissionId] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<AdvisoryChatMessage[]>([
    {
      id: 'init-msg',
      role: 'assistant',
      content:
        'AeroTwin maintenance advisor ready. Ask about current engine condition, anomaly causes, synthetic RUL estimates, degrading parameters, or the latest mission summary.',
      timestamp: new Date().toISOString(),
      source: 'DETERMINISTIC_FALLBACK',
    },
  ]);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    tone: 'info' | 'warning' | 'error' | 'success';
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'warning' | 'error' | 'success' = 'info') => {
    setToastMessage({ text, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(null), 4200);
  }, []);

  const login = useCallback((role = 'Propulsion Systems Lead', name = 'Dr. Elena Vasquez') => {
    const authUser: AuthUser = {
      name,
      role,
      callsign: 'AT-OPS-01',
      avatarUrl: DEFAULT_AVATAR,
    };
    setUser(authUser);
    try {
      sessionStorage.setItem('aerotwin_user', JSON.stringify(authUser));
    } catch {
      // ignore storage errors
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    try {
      sessionStorage.removeItem('aerotwin_user');
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/snapshot');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as LiveSystemSnapshot;
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AeroTwin backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSnapshot();

    const connectWs = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${protocol}://${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data as string) as { type: string; payload: unknown };
          if (parsed.type === 'snapshot') {
            setSnapshot(parsed.payload as LiveSystemSnapshot);
            setLoading(false);
          } else if (parsed.type === 'advisory') {
            const adv = parsed.payload as MaintenanceAdvisory;
            showToast(`New advisory: ${adv.title}`, adv.severity === 'CRITICAL' ? 'error' : 'warning');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        reconnectTimer.current = setTimeout(connectWs, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [refreshSnapshot, showToast]);

  const controlSimulator = useCallback(
    async (payload: {
      action?: 'start' | 'pause' | 'resume' | 'stop' | 'reset';
      scenario?: SimulationScenario;
      speedMs?: number;
      ambientTempC?: number;
      altitudeM?: number;
      engineLoadPct?: number;
    }) => {
      try {
        const res = await fetch('/api/simulator/control', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as LiveSystemSnapshot;
        setSnapshot(data);
        if (payload.action === 'reset') {
          showToast('Simulator reset to nominal baseline.', 'success');
        }
      } catch (err) {
        showToast(`Simulator command failed: ${err instanceof Error ? err.message : 'Error'}`, 'error');
      }
    },
    [showToast]
  );

  const toggleCloudConnectivity = useCallback(
    async (online: boolean) => {
      const res = await fetch('/api/edge/connectivity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { flushedCount: number; duplicatesSkipped: number };
      if (!online) {
        showToast('Cloud uplink disconnected. Edge buffering active.', 'warning');
      } else if (data.flushedCount > 0) {
        showToast(
          `Reconnected: synced ${data.flushedCount} buffered frame(s), ${data.duplicatesSkipped} duplicate(s) skipped.`,
          'success'
        );
      } else {
        showToast('Cloud connectivity restored.', 'success');
      }
      await refreshSnapshot();
      return data;
    },
    [refreshSnapshot, showToast]
  );

  const startDemo = useCallback(async () => {
    try {
      const res = await fetch('/api/demo/start', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('Automated demonstration started.', 'info');
      await refreshSnapshot();
    } catch (err) {
      showToast(`Demo failed to start: ${err instanceof Error ? err.message : 'Error'}`, 'error');
    }
  }, [refreshSnapshot, showToast]);

  const stopDemo = useCallback(async () => {
    try {
      await fetch('/api/demo/stop', { method: 'POST' });
      showToast('Demonstration stopped.', 'info');
      await refreshSnapshot();
    } catch {
      // ignore
    }
  }, [refreshSnapshot, showToast]);

  const createMission = useCallback(
    async (payload: {
      name: string;
      scenario: SimulationScenario;
      ambientTemp: number;
      altitude: number;
      load: number;
    }) => {
      const res = await fetch('/api/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, startImmediately: true }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error ?? 'Failed to create mission', 'error');
        return null;
      }
      const data = (await res.json()) as { mission: MissionSummary };
      showToast(`Mission "${data.mission.name}" launched.`, 'success');
      await refreshSnapshot();
      return data.mission;
    },
    [refreshSnapshot, showToast]
  );

  const stopMission = useCallback(
    async (missionId: string) => {
      const res = await fetch(`/api/missions/${missionId}/stop`, { method: 'POST' });
      if (res.ok) {
        showToast('Mission saved and marked completed.', 'success');
        await refreshSnapshot();
      }
    },
    [refreshSnapshot, showToast]
  );

  const generateAdvisory = useCallback(async () => {
    try {
      const res = await fetch('/api/advisory/generate', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { advisory: MaintenanceAdvisory };
      showToast(
        `Advisory generated (${data.advisory.source === 'GEMINI_AI' ? 'Gemini AI' : 'Rule-based fallback'}).`,
        'success'
      );
      await refreshSnapshot();
      return data.advisory;
    } catch (err) {
      showToast(`Advisory error: ${err instanceof Error ? err.message : 'Error'}`, 'error');
      return null;
    }
  }, [refreshSnapshot, showToast]);

  const askAssistant = useCallback(async (question: string) => {
    const res = await fetch('/api/advisory/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { answer: string; source: 'GEMINI_AI' | 'DETERMINISTIC_FALLBACK' };
  }, []);

  const updateMaintenanceStatus = useCallback(
    async (id: string, status: MaintenanceStatus, notes?: string) => {
      const res = await fetch(`/api/maintenance/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, notes }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { record: MaintenanceRecord };
      showToast(`Work item updated to ${status.replaceAll('_', ' ')}.`, 'success');
      await refreshSnapshot();
      return data.record;
    },
    [refreshSnapshot, showToast]
  );

  return (
    <AeroTwinContext.Provider
      value={{
        user,
        login,
        logout,
        activePage,
        setActivePage,
        wsConnected,
        snapshot,
        loading,
        error,
        refreshSnapshot,
        controlSimulator,
        toggleCloudConnectivity,
        startDemo,
        stopDemo,
        createMission,
        stopMission,
        generateAdvisory,
        askAssistant,
        updateMaintenanceStatus,
        chatHistory,
        setChatHistory,
        toastMessage,
        showToast,
        selectedReplayMissionId,
        setSelectedReplayMissionId,
      }}
    >
      {children}
    </AeroTwinContext.Provider>
  );
};

export function useAeroTwin(): AeroTwinContextValue {
  const ctx = useContext(AeroTwinContext);
  if (!ctx) throw new Error('useAeroTwin must be used inside AeroTwinProvider');
  return ctx;
}
