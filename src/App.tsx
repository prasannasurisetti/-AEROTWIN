import React, { useState } from 'react';
import { AeroTwinProvider, useAeroTwin } from './context/AeroTwinContext.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { LiveTelemetryPage } from './pages/LiveTelemetryPage.tsx';
import { DigitalTwinPage } from './pages/DigitalTwinPage.tsx';
import { EdgeCloudPage } from './pages/EdgeCloudPage.tsx';
import { FaultDetectionPage } from './pages/FaultDetectionPage.tsx';
import { RulPredictionPage } from './pages/RulPredictionPage.tsx';
import { MissionSimulatorPage } from './pages/MissionSimulatorPage.tsx';
import { MissionReplayPage } from './pages/MissionReplayPage.tsx';
import { MaintenancePage } from './pages/MaintenancePage.tsx';
import { AnalyticsReportsPage } from './pages/AnalyticsReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const AeroTwinShell: React.FC = () => {
  const { user, activePage, toastMessage, error } = useAeroTwin();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) {
    return <LoginScreen />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'telemetry':
        return <LiveTelemetryPage />;
      case 'digital-twin':
        return <DigitalTwinPage />;
      case 'edge-cloud':
        return <EdgeCloudPage />;
      case 'fault-detection':
        return <FaultDetectionPage />;
      case 'rul-prediction':
        return <RulPredictionPage />;
      case 'mission-simulator':
        return <MissionSimulatorPage />;
      case 'mission-replay':
        return <MissionReplayPage />;
      case 'maintenance':
        return <MaintenancePage />;
      case 'analytics':
        return <AnalyticsReportsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#060A13] text-slate-100 flex">
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        {error && (
          <div className="no-print mx-4 lg:mx-6 mt-4 px-4 py-2.5 bg-red-950/50 border border-red-500/40 rounded-md text-xs text-red-200">
            Backend connection warning: {error}. Automatic WebSocket reconnection in progress.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{renderPage()}</main>
      </div>

      {toastMessage && (
        <div
          role="status"
          className={`no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-md border text-xs font-medium shadow-xl ${
            toastMessage.tone === 'error'
              ? 'bg-red-950 border-red-500/60 text-red-100'
              : toastMessage.tone === 'warning'
                ? 'bg-amber-950 border-amber-500/60 text-amber-100'
                : toastMessage.tone === 'success'
                  ? 'bg-emerald-950 border-emerald-500/60 text-emerald-100'
                  : 'bg-[#0E182B] border-cyan-500/60 text-cyan-100'
          }`}
        >
          {toastMessage.text}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AeroTwinProvider>
      <AeroTwinShell />
    </AeroTwinProvider>
  );
}
