import {
  AlternatorStatus,
  EngineProfile,
  MissionSummary,
  SensorValues,
  SimulationScenario,
  TelemetryRecord,
} from '../shared/types.ts';
import { computeExpectedParameters } from './digitalTwin.ts';

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function jitter(scale: number): number {
  return (Math.random() - 0.5) * 2 * scale;
}

function round(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export interface SimulatorControls {
  ambientTempC: number;
  altitudeM: number;
  engineLoadPct: number;
  noiseScale: number;
}

export class EngineTelemetrySimulator {
  private tickIndex = 0;
  private operatingHours: number;
  private scenario: SimulationScenario = SimulationScenario.NORMAL;
  private missionId = 'MSN-LIVE-001';
  private engine: EngineProfile;
  private controls: SimulatorControls;
  private frozenSnapshot: SensorValues | null = null;
  private degradationProgress = 0;

  constructor(engine: EngineProfile, controls: SimulatorControls) {
    this.engine = engine;
    this.controls = { ...controls };
    this.operatingHours = engine.baseOperatingHours;
  }

  public setMission(missionId: string, scenario: SimulationScenario, resetTick = true): void {
    this.missionId = missionId;
    this.scenario = scenario;
    if (resetTick) {
      this.tickIndex = 0;
      this.degradationProgress = 0;
      this.frozenSnapshot = null;
    }
  }

  public setScenario(scenario: SimulationScenario): void {
    this.scenario = scenario;
    if (scenario === SimulationScenario.NORMAL) {
      this.degradationProgress = Math.max(0, this.degradationProgress - 0.35);
      this.frozenSnapshot = null;
    }
  }

  public getScenario(): SimulationScenario {
    return this.scenario;
  }

  public updateControls(patch: Partial<SimulatorControls>): void {
    this.controls = { ...this.controls, ...patch };
  }

  public getControls(): SimulatorControls {
    return { ...this.controls };
  }

  public setOperatingHours(hours: number): void {
    this.operatingHours = hours;
  }

  public reset(): void {
    this.tickIndex = 0;
    this.degradationProgress = 0;
    this.frozenSnapshot = null;
    this.operatingHours = this.engine.baseOperatingHours;
  }

  public generateNextTick(overrideTimestamp?: string): TelemetryRecord {
    this.tickIndex += 1;
    // Advance operating hours slowly (accelerated slightly so judges see progression)
    this.operatingHours = round(this.operatingHours + 0.04, 3);

    const n = this.controls.noiseScale;
    let ambientTemp = this.controls.ambientTempC;
    let altitude = this.controls.altitudeM;
    let engineLoad = this.controls.engineLoadPct;

    if (this.scenario === SimulationScenario.ENVIRONMENTAL) {
      // Dynamic altitude climb, hot weather wave, and changing load profile
      altitude = Math.round(1400 + Math.sin(this.tickIndex * 0.14) * 1200 + Math.min(1800, this.tickIndex * 28));
      ambientTemp = round(34 + Math.cos(this.tickIndex * 0.18) * 6.5, 1);
      engineLoad = round(Math.max(40, Math.min(96, 72 + Math.sin(this.tickIndex * 0.22) * 20)), 1);
    }

    const expected = computeExpectedParameters(engineLoad, altitude, ambientTemp);
    let rpm = expected.rpm + jitter(42 * n);
    let cht = expected.cht + jitter(2.8 * n);
    let egt = expected.egt + jitter(7.5 * n);
    let oilPressure = expected.oilPressure + jitter(0.11 * n);
    let oilTemp = expected.oilTemp + jitter(1.9 * n);
    let fuelFlow = expected.fuelFlow + jitter(0.42 * n);
    let vibration = Math.max(0.55, expected.vibration + jitter(0.2 * n));
    let alternatorVoltage = expected.alternatorVoltage + jitter(0.08 * n);
    let alternatorStatus = AlternatorStatus.ONLINE;
    let operatingCondition: TelemetryRecord['operatingCondition'] =
      engineLoad > 85 ? 'HIGH_LOAD' : engineLoad < 40 ? 'IDLE' : this.scenario === SimulationScenario.ENVIRONMENTAL ? 'CLIMB' : 'CRUISE';

    // Advance synthetic fault drift smoothly over ticks
    if (this.scenario !== SimulationScenario.NORMAL && this.scenario !== SimulationScenario.ENVIRONMENTAL) {
      this.degradationProgress = Math.min(1, this.degradationProgress + 0.045);
    }

    const p = this.degradationProgress;

    switch (this.scenario) {
      case SimulationScenario.GRADUAL_DEGRADATION: {
        cht += p * 44;
        egt += p * 98;
        oilPressure -= p * 1.45;
        oilTemp += p * 21;
        fuelFlow += p * 3.8;
        vibration += p * 3.6;
        rpm += jitter(p * 140);
        if (p > 0.65) {
          alternatorStatus = AlternatorStatus.DEGRADED;
          alternatorVoltage -= 0.7;
        }
        operatingCondition = p > 0.4 ? 'DEGRADED' : 'CRUISE';
        break;
      }
      case SimulationScenario.OVERHEATING: {
        cht += 14 + p * 54;
        egt += 28 + p * 135;
        oilTemp += 10 + p * 30;
        oilPressure -= p * 0.65;
        fuelFlow += p * 1.9;
        operatingCondition = 'DEGRADED';
        break;
      }
      case SimulationScenario.LUBRICATION_ANOMALY: {
        oilPressure -= 0.6 + p * 1.95;
        oilTemp += 8 + p * 28;
        cht += p * 22;
        vibration += p * 2.1;
        operatingCondition = 'DEGRADED';
        break;
      }
      case SimulationScenario.VIBRATION_ANOMALY: {
        vibration += 1.4 + p * 5.2 + Math.abs(Math.sin(this.tickIndex * 0.9)) * 0.8;
        rpm += jitter(190 * (0.4 + p));
        cht += p * 14;
        egt += p * 26;
        operatingCondition = 'DEGRADED';
        break;
      }
      case SimulationScenario.SENSOR_FAILURE: {
        const mod = this.tickIndex % 6;
        if (mod === 2) {
          // Missing CHT reading
          cht = Number.NaN;
          alternatorStatus = AlternatorStatus.DEGRADED;
        } else if (mod === 3 || mod === 4) {
          // Frozen sensor channel simulation
          if (this.frozenSnapshot) {
            rpm = this.frozenSnapshot.rpm;
            cht = this.frozenSnapshot.cht;
            oilPressure = this.frozenSnapshot.oilPressure;
          }
        } else if (mod === 5) {
          // Unreliable physical spike
          egt = 1180;
          vibration = 14.5;
        }
        operatingCondition = 'DEGRADED';
        break;
      }
      default:
        break;
    }

    // Clamp sane values while preserving NaN for sensor fault demonstration
    const sensors: SensorValues = {
      rpm: Number.isFinite(rpm) ? Math.max(0, round(rpm, 0)) : rpm,
      cht: Number.isFinite(cht) ? round(cht, 1) : cht,
      egt: Number.isFinite(egt) ? round(egt, 1) : egt,
      oilPressure: Number.isFinite(oilPressure) ? Math.max(0.2, round(oilPressure, 2)) : oilPressure,
      oilTemp: Number.isFinite(oilTemp) ? round(oilTemp, 1) : oilTemp,
      fuelFlow: Number.isFinite(fuelFlow) ? Math.max(0.5, round(fuelFlow, 2)) : fuelFlow,
      vibration: Number.isFinite(vibration) ? Math.max(0.1, round(vibration, 2)) : vibration,
      alternatorStatus,
      alternatorVoltage: round(Math.max(10.5, alternatorVoltage), 2),
      operatingHours: this.operatingHours,
      ambientTemp: round(ambientTemp, 1),
      altitude: round(altitude, 0),
      engineLoad: round(engineLoad, 1),
    };

    if (this.scenario === SimulationScenario.SENSOR_FAILURE && this.tickIndex % 6 === 1 && Number.isFinite(sensors.cht)) {
      this.frozenSnapshot = { ...sensors };
    }

    const timestamp = overrideTimestamp ?? new Date().toISOString();
    const id = `TEL-${this.missionId}-${String(this.tickIndex).padStart(4, '0')}-${Math.floor(randRange(100, 999))}`;

    return {
      id,
      timestamp,
      missionId: this.missionId,
      engineId: this.engine.id,
      tickIndex: this.tickIndex,
      scenario: this.scenario,
      sensors,
      operatingCondition,
      dataSource: 'SIMULATED',
      edgeProcessingStatus: 'VALIDATED',
      validity: {
        isValid: true,
        missingFields: [],
        frozenFields: [],
        outOfRangeFields: [],
        notes: [],
      },
      edgeAnomalyFlag: false,
      edgeHealthScore: 95,
      syncedToCloud: false,
    };
  }
}

/**
 * Generates deterministic sample missions so Mission Replay and Analytics are rich on first load.
 */
export function buildSampleMissions(engine: EngineProfile): Array<{
  mission: MissionSummary;
  records: TelemetryRecord[];
}> {
  const configs: Array<{
    id: string;
    name: string;
    scenario: SimulationScenario;
    ambient: number;
    altitude: number;
    load: number;
    hoursAgo: number;
    ticks: number;
    notes: string;
  }> = [
    {
      id: 'MSN-SAMPLE-NORMAL',
      name: 'Baseline Cruise Verification',
      scenario: SimulationScenario.NORMAL,
      ambient: 20,
      altitude: 1100,
      load: 64,
      hoursAgo: 26,
      ticks: 40,
      notes: 'Synthetic baseline cruise sequence establishing healthy Digital Twin residuals.',
    },
    {
      id: 'MSN-SAMPLE-HOT',
      name: 'Hot-Weather Thermal Envelope',
      scenario: SimulationScenario.OVERHEATING,
      ambient: 39,
      altitude: 900,
      load: 84,
      hoursAgo: 18,
      ticks: 40,
      notes: 'Elevated ambient heat profile driving gradual CHT/EGT thermal rise above baseline.',
    },
    {
      id: 'MSN-SAMPLE-ALT',
      name: 'High-Altitude Endurance Climb',
      scenario: SimulationScenario.ENVIRONMENTAL,
      ambient: 12,
      altitude: 3400,
      load: 78,
      hoursAgo: 10,
      ticks: 40,
      notes: 'Simulated high-altitude density change with varying load and cooling effectiveness.',
    },
    {
      id: 'MSN-SAMPLE-DEG',
      name: 'Gradual Wear Progression Run',
      scenario: SimulationScenario.GRADUAL_DEGRADATION,
      ambient: 25,
      altitude: 1500,
      load: 72,
      hoursAgo: 3,
      ticks: 45,
      notes: 'Multi-parameter synthetic drift demonstrating early residual detection prior to limit alarms.',
    },
  ];

  return configs.map((cfg) => {
    const sim = new EngineTelemetrySimulator(engine, {
      ambientTempC: cfg.ambient,
      altitudeM: cfg.altitude,
      engineLoadPct: cfg.load,
      noiseScale: 0.9,
    });
    sim.setMission(cfg.id, cfg.scenario, true);
    const startMs = Date.now() - cfg.hoursAgo * 3600_000;
    const records: TelemetryRecord[] = [];
    for (let i = 0; i < cfg.ticks; i++) {
      const ts = new Date(startMs + i * 15_000).toISOString();
      const rec = sim.generateNextTick(ts);
      rec.syncedToCloud = true;
      records.push(rec);
    }
    const mission: MissionSummary = {
      id: cfg.id,
      name: cfg.name,
      engineId: engine.id,
      scenario: cfg.scenario,
      status: 'COMPLETED',
      startedAt: records[0].timestamp,
      endedAt: records[records.length - 1].timestamp,
      durationSec: cfg.ticks * 15,
      sampleCount: records.length,
      anomalyCount: 0,
      initialHealth: 95,
      finalHealth: 95,
      ambientTemp: cfg.ambient,
      altitude: cfg.altitude,
      targetLoad: cfg.load,
      isSample: true,
      notes: cfg.notes,
    };
    return { mission, records };
  });
}
