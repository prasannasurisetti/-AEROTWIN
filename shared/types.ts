export enum SimulationScenario {
  NORMAL = 'NORMAL',
  GRADUAL_DEGRADATION = 'GRADUAL_DEGRADATION',
  OVERHEATING = 'OVERHEATING',
  LUBRICATION_ANOMALY = 'LUBRICATION_ANOMALY',
  VIBRATION_ANOMALY = 'VIBRATION_ANOMALY',
  SENSOR_FAILURE = 'SENSOR_FAILURE',
  ENVIRONMENTAL = 'ENVIRONMENTAL',
}

export enum EngineStatus {
  NOMINAL = 'NOMINAL',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export enum AlternatorStatus {
  ONLINE = 'ONLINE',
  DEGRADED = 'DEGRADED',
  FAULT = 'FAULT',
}

export enum AnomalyMethod {
  THRESHOLD = 'THRESHOLD',
  ISOLATION_FOREST = 'ISOLATION_FOREST',
  PHYSICS_RESIDUAL = 'PHYSICS_RESIDUAL',
}

export enum AnomalySeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum MaintenanceStatus {
  PENDING = 'PENDING',
  UNDER_INSPECTION = 'UNDER_INSPECTION',
  COMPLETED = 'COMPLETED',
}

export enum EdgeSyncState {
  ONLINE = 'ONLINE',
  OFFLINE_BUFFERING = 'OFFLINE_BUFFERING',
  SYNCING = 'SYNCING',
}

export enum SimulatorState {
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  STOPPED = 'STOPPED',
}

export type DataSource = 'SIMULATED' | 'HARDWARE_CONNECTED';

export type NavPage =
  | 'overview'
  | 'telemetry'
  | 'digital-twin'
  | 'edge-cloud'
  | 'fault-detection'
  | 'rul-prediction'
  | 'mission-simulator'
  | 'mission-replay'
  | 'maintenance'
  | 'analytics'
  | 'settings';

export interface SensorValues {
  rpm: number;
  cht: number; // Cylinder Head Temp (°C)
  egt: number; // Exhaust Gas Temp (°C)
  oilPressure: number; // bar
  oilTemp: number; // °C
  fuelFlow: number; // L/h
  vibration: number; // mm/s RMS
  alternatorStatus: AlternatorStatus;
  alternatorVoltage: number; // V
  operatingHours: number; // h
  ambientTemp: number; // °C
  altitude: number; // m MSL
  engineLoad: number; // %
}

export interface SensorValidity {
  isValid: boolean;
  missingFields: string[];
  frozenFields: string[];
  outOfRangeFields: string[];
  notes: string[];
}

export interface TelemetryRecord {
  id: string;
  timestamp: string;
  missionId: string;
  engineId: string;
  tickIndex: number;
  scenario: SimulationScenario;
  sensors: SensorValues;
  operatingCondition: 'IDLE' | 'CLIMB' | 'CRUISE' | 'HIGH_LOAD' | 'DESCENT' | 'DEGRADED';
  dataSource: DataSource;
  edgeProcessingStatus: 'VALIDATED' | 'FILTERED' | 'FLAGGED' | 'BUFFERED';
  validity: SensorValidity;
  edgeAnomalyFlag: boolean;
  edgeHealthScore: number;
  syncedToCloud: boolean;
}

export interface ExpectedParameters {
  rpm: number;
  cht: number;
  egt: number;
  oilPressure: number;
  oilTemp: number;
  fuelFlow: number;
  vibration: number;
  alternatorVoltage: number;
}

export interface ResidualMap {
  rpm: number;
  cht: number;
  egt: number;
  oilPressure: number;
  oilTemp: number;
  fuelFlow: number;
  vibration: number;
  alternatorVoltage: number;
}

export interface DigitalTwinState {
  id: string;
  engineId: string;
  missionId: string;
  timestamp: string;
  physical: SensorValues;
  expected: ExpectedParameters;
  residuals: ResidualMap;
  normalizedResiduals: ResidualMap;
  healthScore: number; // 0-100
  status: EngineStatus;
  degradationIndex: number; // 0-1
  thermalStress: number; // 0-100
  lubricationMargin: number; // 0-100
  mechanicalSmoothness: number; // 0-100
  syncLatencyMs: number;
  modelNote: string;
  lastTelemetryId: string;
}

export interface AnomalyEvent {
  id: string;
  timestamp: string;
  missionId: string;
  engineId: string;
  telemetryId: string;
  method: AnomalyMethod;
  severity: AnomalySeverity;
  score: number; // 0-1 (for IF: anomaly score; for threshold/residual: normalized exceedance)
  isAnomaly: boolean;
  affectedSensor: string;
  observedValue: number | null;
  expectedValue: number | null;
  summary: string;
  classificationLabel: 'NORMAL' | 'ABNORMAL';
}

export interface RulPrediction {
  id: string;
  timestamp: string;
  missionId: string;
  engineId: string;
  estimatedRulHours: number;
  uncertaintyHours: number; // +/- std deviation across Random Forest trees
  lowerBoundHours: number;
  upperBoundHours: number;
  healthScore: number;
  degradationTrend: 'STABLE' | 'SLOW_DECLINE' | 'MODERATE_DECLINE' | 'ACCELERATING_DECLINE';
  degradationRatePerHour: number;
  modelStatus: 'READY' | 'DEGRADED_INPUT' | 'FALLBACK';
  modelEngine: string;
  dataOriginLabel: 'SYNTHETIC_TRAINING_AND_PREDICTION';
  featureContributions: Array<{ feature: string; impact: number }>;
}

export interface MaintenanceAdvisory {
  id: string;
  timestamp: string;
  missionId: string;
  engineId: string;
  title: string;
  severity: AnomalySeverity;
  affectedSubsystem: string;
  supportingEvidence: string[];
  recommendedInspection: string;
  uncertaintyNote: string;
  explanation: string;
  source: 'GEMINI_AI' | 'DETERMINISTIC_FALLBACK';
  relatedAnomalyId?: string;
}

export interface MaintenanceRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  engineId: string;
  missionId: string;
  title: string;
  subsystem: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: MaintenanceStatus;
  recommendedAction: string;
  evidenceSummary: string;
  advisoryId?: string;
  notes: string;
}

export interface EdgeSyncRecord {
  id: string;
  timestamp: string;
  eventType: 'ONLINE_SYNC' | 'OFFLINE_DETECTED' | 'BUFFERED' | 'RECONNECT_SYNC' | 'DUPLICATE_SKIPPED' | 'VALIDATION_FILTER';
  recordsProcessed: number;
  duplicatesSkipped: number;
  bufferSizeAfter: number;
  message: string;
}

export interface MissionSummary {
  id: string;
  name: string;
  engineId: string;
  scenario: SimulationScenario;
  status: 'ACTIVE' | 'COMPLETED';
  startedAt: string;
  endedAt?: string;
  durationSec: number;
  sampleCount: number;
  anomalyCount: number;
  initialHealth: number;
  finalHealth: number;
  ambientTemp: number;
  altitude: number;
  targetLoad: number;
  isSample?: boolean;
  notes: string;
}

export interface EngineProfile {
  id: string;
  name: string;
  architecture: string;
  cylinders: number;
  displacementCc: number;
  ratedRpm: number;
  baseOperatingHours: number;
  dataSource: DataSource;
  nominalLimits: {
    rpmMax: number;
    chtWarn: number;
    chtCrit: number;
    egtWarn: number;
    egtCrit: number;
    oilPressLowWarn: number;
    oilPressLowCrit: number;
    oilTempWarn: number;
    oilTempCrit: number;
    vibrationWarn: number;
    vibrationCrit: number;
    fuelFlowMax: number;
  };
}

export interface SystemConfiguration {
  engineId: string;
  simulationSpeedMs: number;
  defaultScenario: SimulationScenario;
  ambientTempC: number;
  altitudeM: number;
  engineLoadPct: number;
  edgeNodeId: string;
  edgeBufferCapacity: number;
  edgeCheckIntervalMs: number;
  cloudEndpointLabel: string;
  anomalyScoreThreshold: number;
  sensorNoiseScale: number;
  autoSaveTelemetry: boolean;
  storageBackend: 'LOCAL_JSON_PERSISTENCE';
  mlRuntime: 'NODE_TYPESCRIPT_ENSEMBLE';
  geminiConfigured: boolean;
  geminiModel: string;
}

export interface DemoStageInfo {
  active: boolean;
  stageIndex: number;
  totalStages: number;
  stageKey: string;
  label: string;
  description: string;
  completedStages: string[];
  startedAt?: string;
}

export interface EdgeStatusSnapshot {
  nodeId: string;
  syncState: EdgeSyncState;
  isOnline: boolean;
  bufferSize: number;
  bufferCapacity: number;
  totalReceived: number;
  totalSynced: number;
  totalDuplicatesSkipped: number;
  totalFilteredInvalid: number;
  lastSyncAt: string | null;
  lastLatencyMs: number;
  edgeHealthEstimate: number;
  edgeAnomalyCount: number;
  recentBufferPreview: Array<{
    id: string;
    timestamp: string;
    rpm: number;
    cht: number;
    oilPressure: number;
    vibration: number;
  }>;
}

export interface LiveSystemSnapshot {
  timestamp: string;
  simulatorState: SimulatorState;
  scenario: SimulationScenario;
  speedMs: number;
  engine: EngineProfile;
  activeMission: MissionSummary | null;
  latestTelemetry: TelemetryRecord | null;
  digitalTwin: DigitalTwinState | null;
  edgeStatus: EdgeStatusSnapshot;
  latestRul: RulPrediction | null;
  latestAnomalies: AnomalyEvent[];
  latestAdvisories: MaintenanceAdvisory[];
  activeMaintenanceCount: number;
  recentTelemetry: TelemetryRecord[];
  recentRulHistory: Array<{
    timestamp: string;
    operatingHours: number;
    estimatedRulHours: number;
    lowerBoundHours: number;
    upperBoundHours: number;
    healthScore: number;
  }>;
  demo: DemoStageInfo;
  config: SystemConfiguration;
  mlInfo: {
    isolationForestTrees: number;
    isolationForestSampleSize: number;
    isolationForestTrainedOn: number;
    randomForestTrees: number;
    randomForestTrainedOn: number;
    runtimeNote: string;
  };
  alertStats: {
    thresholdCount: number;
    isolationForestCount: number;
    residualCount: number;
    criticalCount: number;
    warningCount: number;
  };
}

export const SCENARIO_META: Record<
  SimulationScenario,
  { label: string; shortLabel: string; description: string; severityTone: 'normal' | 'warning' | 'critical' }
> = {
  [SimulationScenario.NORMAL]: {
    label: 'Normal Operation',
    shortLabel: 'Normal',
    description: 'Stable cruise parameters with small realistic stochastic variations.',
    severityTone: 'normal',
  },
  [SimulationScenario.GRADUAL_DEGRADATION]: {
    label: 'Gradual Degradation',
    shortLabel: 'Degradation',
    description: 'Slowly drifting CHT, EGT, oil pressure, fuel flow, and vibration wear trends.',
    severityTone: 'warning',
  },
  [SimulationScenario.OVERHEATING]: {
    label: 'Overheating Scenario',
    shortLabel: 'Overheat',
    description: 'Progressive thermal rise across CHT, EGT, and oil temperature above nominal cooling envelope.',
    severityTone: 'critical',
  },
  [SimulationScenario.LUBRICATION_ANOMALY]: {
    label: 'Lubrication Anomaly',
    shortLabel: 'Lubrication',
    description: 'Gradual oil pressure drop coupled with elevated oil temperature and bearing drag.',
    severityTone: 'critical',
  },
  [SimulationScenario.VIBRATION_ANOMALY]: {
    label: 'Vibration Anomaly',
    shortLabel: 'Vibration',
    description: 'Escalating RMS vibration with harmonic RPM jitter indicating simulated imbalance.',
    severityTone: 'warning',
  },
  [SimulationScenario.SENSOR_FAILURE]: {
    label: 'Sensor Failure',
    shortLabel: 'Sensor Fault',
    description: 'Injected missing readings, frozen channels, and out-of-range spikes tested by edge filtering.',
    severityTone: 'warning',
  },
  [SimulationScenario.ENVIRONMENTAL]: {
    label: 'Environmental Simulation',
    shortLabel: 'Environment',
    description: 'Dynamic high-altitude, elevated ambient heat, and cycling engine load profile.',
    severityTone: 'normal',
  },
};

export interface AdvisoryChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source?: 'GEMINI_AI' | 'DETERMINISTIC_FALLBACK';
}
