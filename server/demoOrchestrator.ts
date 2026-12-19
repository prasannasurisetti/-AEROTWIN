import { DemoStageInfo, SimulationScenario } from '../shared/types.ts';

export interface DemoCallbacks {
  initializeHealthy: () => void;
  setScenario: (scenario: SimulationScenario) => void;
  setCloudOnline: (online: boolean) => void;
  generateAdvisory: () => Promise<void>;
  saveAndFinalizeDemoMission: () => void;
  onUpdate: () => void;
}

const DEMO_STAGES: Array<{
  key: string;
  label: string;
  description: string;
  durationMs: number;
}> = [
  {
    key: 'init',
    label: 'Initialize Healthy Engine',
    description: 'Resetting AT-Boxer-4 synthetic telemetry and calibrating baseline cruise parameters.',
    durationMs: 2800,
  },
  {
    key: 'twin_sync',
    label: 'Synchronize Digital Twin',
    description: 'Streaming live telemetry via WebSocket and aligning virtual expected engine state.',
    durationMs: 3200,
  },
  {
    key: 'degradation',
    label: 'Inject Gradual Degradation',
    description: 'Introducing progressive thermal, lubrication, and vibration wear drift.',
    durationMs: 4200,
  },
  {
    key: 'residuals',
    label: 'Monitor Model Residuals',
    description: 'Tracking rising Actual − Expected deviations before static threshold alarms trip.',
    durationMs: 3600,
  },
  {
    key: 'ml_anomaly',
    label: 'ML Anomaly Detection',
    description: 'Isolation Forest ensemble evaluates incoming residual vectors for statistical deviation.',
    durationMs: 3600,
  },
  {
    key: 'rul_advisory',
    label: 'RUL & Maintenance Advisory',
    description: 'Updating Random Forest RUL prediction and generating grounded maintenance advisory.',
    durationMs: 3600,
  },
  {
    key: 'offline',
    label: 'Simulate Cloud Disconnect',
    description: 'Dropping cloud uplink — edge node buffers telemetry locally with anomaly checks active.',
    durationMs: 4800,
  },
  {
    key: 'reconnect',
    label: 'Restore & Synchronize',
    description: 'Restoring connectivity, draining edge buffer in timestamp order, and guarding duplicates.',
    durationMs: 3600,
  },
  {
    key: 'complete',
    label: 'Mission Saved for Replay',
    description: 'Demonstration mission saved to persistence. Open Mission Replay to scrub the event timeline.',
    durationMs: 0,
  },
];

export class DemoOrchestrator {
  private timers: NodeJS.Timeout[] = [];
  private state: DemoStageInfo = {
    active: false,
    stageIndex: 0,
    totalStages: DEMO_STAGES.length,
    stageKey: 'idle',
    label: 'Ready',
    description: 'Click START DEMO to run the repeatable end-to-end AeroTwin walkthrough.',
    completedStages: [],
  };

  public getStatus(): DemoStageInfo {
    return { ...this.state, completedStages: [...this.state.completedStages] };
  }

  public stop(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.state = {
      ...this.state,
      active: false,
    };
  }

  public start(callbacks: DemoCallbacks): void {
    this.stop();
    const startedAt = new Date().toISOString();
    const completed: string[] = [];

    const runStage = (idx: number) => {
      const stage = DEMO_STAGES[idx];
      if (!stage) return;

      this.state = {
        active: idx < DEMO_STAGES.length - 1,
        stageIndex: idx + 1,
        totalStages: DEMO_STAGES.length,
        stageKey: stage.key,
        label: stage.label,
        description: stage.description,
        completedStages: [...completed],
        startedAt,
      };

      switch (stage.key) {
        case 'init':
          callbacks.initializeHealthy();
          break;
        case 'twin_sync':
          callbacks.setScenario(SimulationScenario.NORMAL);
          break;
        case 'degradation':
          callbacks.setScenario(SimulationScenario.GRADUAL_DEGRADATION);
          break;
        case 'rul_advisory':
          void callbacks.generateAdvisory();
          break;
        case 'offline':
          callbacks.setCloudOnline(false);
          break;
        case 'reconnect':
          callbacks.setCloudOnline(true);
          break;
        case 'complete':
          callbacks.saveAndFinalizeDemoMission();
          break;
        default:
          break;
      }

      callbacks.onUpdate();

      if (stage.durationMs > 0 && idx + 1 < DEMO_STAGES.length) {
        const timer = setTimeout(() => {
          completed.push(stage.key);
          runStage(idx + 1);
        }, stage.durationMs);
        this.timers.push(timer);
      } else {
        completed.push(stage.key);
        this.state.completedStages = [...completed];
        callbacks.onUpdate();
      }
    };

    runStage(0);
  }
}
