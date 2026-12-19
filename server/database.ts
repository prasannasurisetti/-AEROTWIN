import fs from 'fs';
import path from 'path';
import {
  AnomalyEvent,
  DigitalTwinState,
  EdgeSyncRecord,
  EngineProfile,
  MaintenanceAdvisory,
  MaintenanceRecord,
  MissionSummary,
  RulPrediction,
  SimulationScenario,
  SystemConfiguration,
  TelemetryRecord,
} from '../shared/types.ts';

export interface DatabaseSchema {
  engines: EngineProfile[];
  telemetry: TelemetryRecord[];
  missions: MissionSummary[];
  digitalTwinStates: DigitalTwinState[];
  anomalyEvents: AnomalyEvent[];
  rulPredictions: RulPrediction[];
  maintenanceAdvisories: MaintenanceAdvisory[];
  maintenanceRecords: MaintenanceRecord[];
  edgeSyncRecords: EdgeSyncRecord[];
  systemConfig: SystemConfiguration;
}

const MAX_TELEMETRY_RECORDS = 3000;
const MAX_TWIN_STATES = 600;
const MAX_ANOMALY_EVENTS = 500;
const MAX_RUL_PREDICTIONS = 300;
const MAX_ADVISORIES = 100;
const MAX_SYNC_RECORDS = 300;

export const DEFAULT_ENGINE: EngineProfile = {
  id: 'ENG-AT4-001',
  name: 'AT-Boxer-4 (Synthetic Ref)',
  architecture: '4-Cylinder Horizontally Opposed Piston (Air/Oil Cooled)',
  cylinders: 4,
  displacementCc: 1352,
  ratedRpm: 5800,
  baseOperatingHours: 412.5,
  dataSource: 'SIMULATED',
  // Documented synthetic demonstration envelopes — NOT certified aircraft engine limits.
  nominalLimits: {
    rpmMax: 5800,
    chtWarn: 195,
    chtCrit: 215,
    egtWarn: 810,
    egtCrit: 860,
    oilPressLowWarn: 2.3,
    oilPressLowCrit: 1.7,
    oilTempWarn: 112,
    oilTempCrit: 126,
    vibrationWarn: 4.5,
    vibrationCrit: 7.0,
    fuelFlowMax: 34,
  },
};

export const DEFAULT_CONFIG: SystemConfiguration = {
  engineId: DEFAULT_ENGINE.id,
  simulationSpeedMs: 1200,
  defaultScenario: SimulationScenario.NORMAL,
  ambientTempC: 22,
  altitudeM: 1200,
  engineLoadPct: 68,
  edgeNodeId: 'EDGE-UAV-NODE-01',
  edgeBufferCapacity: 400,
  edgeCheckIntervalMs: 1000,
  cloudEndpointLabel: 'AeroTwin Cloud API (Local Express + WS)',
  anomalyScoreThreshold: 0.56,
  sensorNoiseScale: 1.0,
  autoSaveTelemetry: true,
  storageBackend: 'LOCAL_JSON_PERSISTENCE',
  mlRuntime: 'NODE_TYPESCRIPT_ENSEMBLE',
  geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
  geminiModel: 'gemini-helium',
};

export class AeroTwinDatabase {
  private filePath: string;
  private data: DatabaseSchema;
  private telemetryIds = new Set<string>();
  private telemetryTimeKeys = new Set<string>();
  private saveTimer: NodeJS.Timeout | null = null;
  private persistEnabled: boolean;

  constructor(customPath?: string, persistEnabled = true) {
    this.persistEnabled = persistEnabled;
    this.filePath = customPath ?? path.resolve(process.cwd(), 'data', 'aerotwin-db.json');
    this.data = this.createEmptySchema();
    if (this.persistEnabled) {
      this.load();
    }
  }

  private createEmptySchema(): DatabaseSchema {
    return {
      engines: [structuredClone(DEFAULT_ENGINE)],
      telemetry: [],
      missions: [],
      digitalTwinStates: [],
      anomalyEvents: [],
      rulPredictions: [],
      maintenanceAdvisories: [],
      maintenanceRecords: [],
      edgeSyncRecords: [],
      systemConfig: {
        ...DEFAULT_CONFIG,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
      },
    };
  }

  private load(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        this.data = {
          engines: parsed.engines?.length ? parsed.engines : [structuredClone(DEFAULT_ENGINE)],
          telemetry: parsed.telemetry ?? [],
          missions: parsed.missions ?? [],
          digitalTwinStates: parsed.digitalTwinStates ?? [],
          anomalyEvents: parsed.anomalyEvents ?? [],
          rulPredictions: parsed.rulPredictions ?? [],
          maintenanceAdvisories: parsed.maintenanceAdvisories ?? [],
          maintenanceRecords: parsed.maintenanceRecords ?? [],
          edgeSyncRecords: parsed.edgeSyncRecords ?? [],
          systemConfig: {
            ...DEFAULT_CONFIG,
            ...(parsed.systemConfig ?? {}),
            geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
          },
        };
        this.rebuildIndices();
      } else {
        this.saveImmediate();
      }
    } catch (err) {
      console.error('[AeroTwinDatabase] Failed to load DB, initializing fresh schema:', err);
      this.data = this.createEmptySchema();
      this.rebuildIndices();
    }
  }

  private rebuildIndices(): void {
    this.telemetryIds.clear();
    this.telemetryTimeKeys.clear();
    for (const r of this.data.telemetry) {
      this.telemetryIds.add(r.id);
      this.telemetryTimeKeys.add(`${r.missionId}:${r.timestamp}`);
    }
  }

  private scheduleSave(): void {
    if (!this.persistEnabled) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveImmediate();
    }, 600);
  }

  public saveImmediate(): void {
    if (!this.persistEnabled) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('[AeroTwinDatabase] Failed to persist DB:', err);
    }
  }

  public getEngine(engineId?: string): EngineProfile {
    const id = engineId ?? this.data.systemConfig.engineId;
    return this.data.engines.find((e) => e.id === id) ?? this.data.engines[0];
  }

  public updateEngine(patch: Partial<EngineProfile>): EngineProfile {
    const engine = this.getEngine(patch.id);
    Object.assign(engine, patch);
    this.scheduleSave();
    return engine;
  }

  public getConfig(): SystemConfiguration {
    return {
      ...this.data.systemConfig,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    };
  }

  public updateConfig(patch: Partial<SystemConfiguration>): SystemConfiguration {
    const safePatch: Partial<SystemConfiguration> = { ...patch };
    delete safePatch.geminiConfigured;
    delete safePatch.storageBackend;
    delete safePatch.mlRuntime;
    this.data.systemConfig = {
      ...this.data.systemConfig,
      ...safePatch,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    };
    this.scheduleSave();
    return this.getConfig();
  }

  /**
   * Insert telemetry record with strict duplicate protection on ID and (missionId + timestamp).
   * Returns true if inserted, false if duplicate skipped.
   */
  public insertTelemetry(record: TelemetryRecord): boolean {
    const timeKey = `${record.missionId}:${record.timestamp}`;
    if (this.telemetryIds.has(record.id) || this.telemetryTimeKeys.has(timeKey)) {
      return false;
    }
    this.data.telemetry.push(record);
    this.telemetryIds.add(record.id);
    this.telemetryTimeKeys.add(timeKey);
    if (this.data.telemetry.length > MAX_TELEMETRY_RECORDS) {
      const removed = this.data.telemetry.splice(0, this.data.telemetry.length - MAX_TELEMETRY_RECORDS);
      for (const item of removed) {
        this.telemetryIds.delete(item.id);
        this.telemetryTimeKeys.delete(`${item.missionId}:${item.timestamp}`);
      }
    }
    this.scheduleSave();
    return true;
  }

  public getTelemetry(options?: { missionId?: string; limit?: number; from?: string; to?: string }): TelemetryRecord[] {
    let rows = this.data.telemetry;
    if (options?.missionId) {
      rows = rows.filter((r) => r.missionId === options.missionId);
    }
    if (options?.from) {
      const fromMs = Date.parse(options.from);
      if (!Number.isNaN(fromMs)) {
        rows = rows.filter((r) => Date.parse(r.timestamp) >= fromMs);
      }
    }
    if (options?.to) {
      const toMs = Date.parse(options.to);
      if (!Number.isNaN(toMs)) {
        rows = rows.filter((r) => Date.parse(r.timestamp) <= toMs);
      }
    }
    if (options?.limit && rows.length > options.limit) {
      return rows.slice(rows.length - options.limit);
    }
    return rows;
  }

  public insertTwinState(state: DigitalTwinState): void {
    this.data.digitalTwinStates.push(state);
    if (this.data.digitalTwinStates.length > MAX_TWIN_STATES) {
      this.data.digitalTwinStates.splice(0, this.data.digitalTwinStates.length - MAX_TWIN_STATES);
    }
    this.scheduleSave();
  }

  public getTwinStates(limit = 60, missionId?: string): DigitalTwinState[] {
    const filtered = missionId
      ? this.data.digitalTwinStates.filter((s) => s.missionId === missionId)
      : this.data.digitalTwinStates;
    return filtered.slice(-limit);
  }

  public insertMission(mission: MissionSummary): MissionSummary {
    const existing = this.data.missions.find((m) => m.id === mission.id);
    if (existing) {
      Object.assign(existing, mission);
      this.scheduleSave();
      return existing;
    }
    this.data.missions.unshift(mission);
    this.scheduleSave();
    return mission;
  }

  public updateMission(missionId: string, patch: Partial<MissionSummary>): MissionSummary | null {
    const m = this.data.missions.find((item) => item.id === missionId);
    if (!m) return null;
    Object.assign(m, patch);
    this.scheduleSave();
    return m;
  }

  public getMissions(): MissionSummary[] {
    return this.data.missions;
  }

  public getMission(missionId: string): MissionSummary | null {
    return this.data.missions.find((m) => m.id === missionId) ?? null;
  }

  public insertAnomaly(event: AnomalyEvent): boolean {
    if (this.data.anomalyEvents.some((a) => a.id === event.id)) {
      return false;
    }
    this.data.anomalyEvents.unshift(event);
    if (this.data.anomalyEvents.length > MAX_ANOMALY_EVENTS) {
      this.data.anomalyEvents.length = MAX_ANOMALY_EVENTS;
    }
    this.scheduleSave();
    return true;
  }

  public getAnomalies(options?: { missionId?: string; method?: string; limit?: number }): AnomalyEvent[] {
    let rows = this.data.anomalyEvents;
    if (options?.missionId) {
      rows = rows.filter((a) => a.missionId === options.missionId);
    }
    if (options?.method) {
      rows = rows.filter((a) => a.method === options.method);
    }
    return rows.slice(0, options?.limit ?? 150);
  }

  public insertRulPrediction(pred: RulPrediction): void {
    this.data.rulPredictions.push(pred);
    if (this.data.rulPredictions.length > MAX_RUL_PREDICTIONS) {
      this.data.rulPredictions.splice(0, this.data.rulPredictions.length - MAX_RUL_PREDICTIONS);
    }
    this.scheduleSave();
  }

  public getRulPredictions(limit = 100, missionId?: string): RulPrediction[] {
    const rows = missionId
      ? this.data.rulPredictions.filter((p) => p.missionId === missionId)
      : this.data.rulPredictions;
    return rows.slice(-limit);
  }

  public insertAdvisory(advisory: MaintenanceAdvisory): void {
    if (this.data.maintenanceAdvisories.some((a) => a.id === advisory.id)) return;
    this.data.maintenanceAdvisories.unshift(advisory);
    if (this.data.maintenanceAdvisories.length > MAX_ADVISORIES) {
      this.data.maintenanceAdvisories.length = MAX_ADVISORIES;
    }
    this.scheduleSave();
  }

  public getAdvisories(limit = 50): MaintenanceAdvisory[] {
    return this.data.maintenanceAdvisories.slice(0, limit);
  }

  public insertMaintenanceRecord(record: MaintenanceRecord): MaintenanceRecord {
    const existing = this.data.maintenanceRecords.find((r) => r.id === record.id);
    if (existing) {
      Object.assign(existing, record);
      this.scheduleSave();
      return existing;
    }
    this.data.maintenanceRecords.unshift(record);
    this.scheduleSave();
    return record;
  }

  public updateMaintenanceRecord(id: string, patch: Partial<MaintenanceRecord>): MaintenanceRecord | null {
    const existing = this.data.maintenanceRecords.find((r) => r.id === id);
    if (!existing) return null;
    Object.assign(existing, patch, { updatedAt: new Date().toISOString() });
    this.scheduleSave();
    return existing;
  }

  public getMaintenanceRecords(): MaintenanceRecord[] {
    return this.data.maintenanceRecords;
  }

  public insertSyncRecord(record: EdgeSyncRecord): void {
    this.data.edgeSyncRecords.unshift(record);
    if (this.data.edgeSyncRecords.length > MAX_SYNC_RECORDS) {
      this.data.edgeSyncRecords.length = MAX_SYNC_RECORDS;
    }
    this.scheduleSave();
  }

  public getSyncRecords(limit = 80): EdgeSyncRecord[] {
    return this.data.edgeSyncRecords.slice(0, limit);
  }

  public getStorageSummary(): {
    backend: string;
    filePath: string;
    counts: Record<string, number>;
  } {
    return {
      backend: 'Local File Persistence (JSON Store — Firestore fallback)',
      filePath: this.filePath,
      counts: {
        engines: this.data.engines.length,
        telemetry: this.data.telemetry.length,
        missions: this.data.missions.length,
        digitalTwinStates: this.data.digitalTwinStates.length,
        anomalyEvents: this.data.anomalyEvents.length,
        rulPredictions: this.data.rulPredictions.length,
        maintenanceAdvisories: this.data.maintenanceAdvisories.length,
        maintenanceRecords: this.data.maintenanceRecords.length,
        edgeSyncRecords: this.data.edgeSyncRecords.length,
      },
    };
  }

  public exportAllJson(): DatabaseSchema {
    return structuredClone(this.data);
  }

  public resetOperationalData(): void {
    const config = this.data.systemConfig;
    const engines = this.data.engines;
    this.data = this.createEmptySchema();
    this.data.systemConfig = config;
    this.data.engines = engines;
    this.rebuildIndices();
    this.saveImmediate();
  }
}
