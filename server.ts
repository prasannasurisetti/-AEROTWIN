import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  AnomalyMethod,
  AnomalySeverity,
  LiveSystemSnapshot,
  MaintenanceRecord,
  MaintenanceStatus,
  MissionSummary,
  SimulationScenario,
  SimulatorState,
  SystemConfiguration,
} from './shared/types.ts';
import { AeroTwinDatabase } from './server/database.ts';
import { DigitalTwinEngine } from './server/digitalTwin.ts';
import { EdgeProcessorNode } from './server/edgeProcessor.ts';
import { EngineTelemetrySimulator, buildSampleMissions } from './server/simulator.ts';
import { IsolationForestDetector } from './server/ml/isolationForest.ts';
import { RandomForestRulPredictor } from './server/ml/randomForestRul.ts';
import { answerAssistantQuestion, generateMaintenanceAdvisory } from './server/ai/advisoryService.ts';
import { DemoOrchestrator } from './server/demoOrchestrator.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize core backend subsystems
const db = new AeroTwinDatabase();
const config = db.getConfig();
const engine = db.getEngine();
const twinEngine = new DigitalTwinEngine();
const edgeNode = new EdgeProcessorNode(config.edgeNodeId, config.edgeBufferCapacity);
const isolationForest = new IsolationForestDetector();
const rulPredictor = new RandomForestRulPredictor();
const simulator = new EngineTelemetrySimulator(engine, {
  ambientTempC: config.ambientTempC,
  altitudeM: config.altitudeM,
  engineLoadPct: config.engineLoadPct,
  noiseScale: config.sensorNoiseScale,
});
const demoOrchestrator = new DemoOrchestrator();

let simulatorState: SimulatorState = SimulatorState.RUNNING;
let speedMs: number = Math.max(300, Math.min(4000, config.simulationSpeedMs));
let simTimer: NodeJS.Timeout | null = null;
let activeMission: MissionSummary | null = null;
let lastAdvisoryAt = 0;

const app = express();
app.use(express.json({ limit: '2mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const wsClients = new Set<WebSocket>();

function broadcast(type: string, payload: unknown): void {
  const msg = JSON.stringify({ type, payload });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

function seedSampleDataIfEmpty(): void {
  if (db.getMissions().length > 0) {
    const existingActive = db.getMissions().find((m) => m.status === 'ACTIVE');
    activeMission = existingActive ?? null;
    return;
  }

  const samples = buildSampleMissions(engine);
  for (const { mission, records } of samples) {
    const tempTwin = new DigitalTwinEngine();
    let initialHealth = 95;
    let finalHealth = 95;
    let anomalyCount = 0;

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const twinState = tempTwin.synchronize(rec, engine, 12);
      if (i === 0) initialHealth = twinState.healthScore;
      finalHealth = twinState.healthScore;
      rec.edgeHealthScore = twinState.healthScore;
      db.insertTelemetry(rec);

      const evalRes = isolationForest.evaluate(rec, twinState, engine, config.anomalyScoreThreshold);
      if (evalRes.events.length > 0) {
        anomalyCount += evalRes.events.length;
        // Record select representative anomalies so history is clean and informative
        if (i % 6 === 0 || i === records.length - 1) {
          for (const ev of evalRes.events) {
            db.insertAnomaly(ev);
          }
        }
      }
      if (i === records.length - 1) {
        db.insertTwinState(twinState);
        const rul = rulPredictor.predict(rec, twinState, engine, Math.min(1, anomalyCount / records.length));
        db.insertRulPrediction(rul);
      }
    }

    mission.initialHealth = initialHealth;
    mission.finalHealth = finalHealth;
    mission.anomalyCount = anomalyCount;
    db.insertMission(mission);
  }

  // Seed initial maintenance records aligned with sample degradation mission
  const now = new Date().toISOString();
  db.insertMaintenanceRecord({
    id: 'MNT-SEED-001',
    createdAt: now,
    updatedAt: now,
    engineId: engine.id,
    missionId: 'MSN-SAMPLE-DEG',
    title: 'Thermal Margin & CHT Baffle Inspection',
    subsystem: 'Cylinder & Cooling / Exhaust',
    priority: 'HIGH',
    status: MaintenanceStatus.PENDING,
    recommendedAction:
      'Decision-support check: Inspect cooling baffle seals, fin cleanliness, and exhaust manifold mounting hardware after Gradual Wear Progression Run.',
    evidenceSummary: 'CHT residual drifted upward during synthetic gradual degradation mission.',
    notes: 'Seeded from sample mission telemetry.',
  });
  db.insertMaintenanceRecord({
    id: 'MNT-SEED-002',
    createdAt: now,
    updatedAt: now,
    engineId: engine.id,
    missionId: 'MSN-SAMPLE-HOT',
    title: 'Oil Cooler Airflow & Viscosity Check',
    subsystem: 'Lubrication System',
    priority: 'MEDIUM',
    status: MaintenanceStatus.UNDER_INSPECTION,
    recommendedAction:
      'Decision-support check: Confirm oil cooler louver clearance and check oil pressure transducer stability.',
    evidenceSummary: 'Elevated oil temperature observed in Hot-Weather Thermal Envelope mission.',
    notes: 'Awaiting synthetic inspection sign-off.',
  });
  db.insertMaintenanceRecord({
    id: 'MNT-SEED-003',
    createdAt: now,
    updatedAt: now,
    engineId: engine.id,
    missionId: 'MSN-SAMPLE-NORMAL',
    title: 'Post-Cruise Baseline Calibration Log',
    subsystem: 'General Powerplant Telemetry',
    priority: 'LOW',
    status: MaintenanceStatus.COMPLETED,
    recommendedAction: 'Archive baseline sensor signatures for Digital Twin comparison.',
    evidenceSummary: 'All sensors remained within nominal synthetic cruise tolerances.',
    notes: 'Completed during initial reference flight.',
  });

  db.saveImmediate();
}

function startNewMission(name: string, scenario: SimulationScenario, ambientTemp?: number, altitude?: number, load?: number): MissionSummary {
  if (activeMission && activeMission.status === 'ACTIVE') {
    activeMission.status = 'COMPLETED';
    activeMission.endedAt = new Date().toISOString();
    db.updateMission(activeMission.id, activeMission);
  }
  const controls = simulator.getControls();
  const useAmbient = ambientTemp ?? controls.ambientTempC;
  const useAlt = altitude ?? controls.altitudeM;
  const useLoad = load ?? controls.engineLoadPct;

  simulator.updateControls({
    ambientTempC: useAmbient,
    altitudeM: useAlt,
    engineLoadPct: useLoad,
  });

  const id = `MSN-${Date.now().toString(36).toUpperCase()}`;
  const mission: MissionSummary = {
    id,
    name,
    engineId: engine.id,
    scenario,
    status: 'ACTIVE',
    startedAt: new Date().toISOString(),
    durationSec: 0,
    sampleCount: 0,
    anomalyCount: 0,
    initialHealth: twinEngine.getState()?.healthScore ?? 96,
    finalHealth: twinEngine.getState()?.healthScore ?? 96,
    ambientTemp: useAmbient,
    altitude: useAlt,
    targetLoad: useLoad,
    notes: `Simulated mission running ${scenario} scenario.`,
  };

  activeMission = db.insertMission(mission);
  simulator.setMission(mission.id, scenario, true);
  return activeMission;
}

function getAlertStats() {
  const anomalies = db.getAnomalies({ limit: 400 });
  return {
    thresholdCount: anomalies.filter((a) => a.method === AnomalyMethod.THRESHOLD).length,
    isolationForestCount: anomalies.filter((a) => a.method === AnomalyMethod.ISOLATION_FOREST).length,
    residualCount: anomalies.filter((a) => a.method === AnomalyMethod.PHYSICS_RESIDUAL).length,
    criticalCount: anomalies.filter((a) => a.severity === AnomalySeverity.CRITICAL).length,
    warningCount: anomalies.filter((a) => a.severity === AnomalySeverity.HIGH || a.severity === AnomalySeverity.MEDIUM).length,
  };
}

function buildSnapshot(): LiveSystemSnapshot {
  const recentTelemetry = db.getTelemetry({
    missionId: activeMission?.id,
    limit: 60,
  });
  const latestTelemetry =
    recentTelemetry[recentTelemetry.length - 1] ?? db.getTelemetry({ limit: 1 })[0] ?? null;
  const latestRul = db.getRulPredictions(1)[0] ?? null;
  const rulHistory = db.getRulPredictions(40).map((r) => ({
    timestamp: r.timestamp,
    operatingHours: latestTelemetry?.sensors.operatingHours ?? engine.baseOperatingHours,
    estimatedRulHours: r.estimatedRulHours,
    lowerBoundHours: r.lowerBoundHours,
    upperBoundHours: r.upperBoundHours,
    healthScore: r.healthScore,
  }));
  const maint = db.getMaintenanceRecords();
  const activeMaintenanceCount = maint.filter((m) => m.status !== MaintenanceStatus.COMPLETED).length;

  return {
    timestamp: new Date().toISOString(),
    simulatorState,
    scenario: simulator.getScenario(),
    speedMs,
    engine,
    activeMission,
    latestTelemetry,
    digitalTwin: twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null,
    edgeStatus: edgeNode.getStatus(),
    latestRul,
    latestAnomalies: db.getAnomalies({ limit: 25 }),
    latestAdvisories: db.getAdvisories(12),
    activeMaintenanceCount,
    recentTelemetry,
    recentRulHistory: rulHistory,
    demo: demoOrchestrator.getStatus(),
    config: db.getConfig(),
    mlInfo: {
      isolationForestTrees: isolationForest.getModelInfo().trees,
      isolationForestSampleSize: isolationForest.getModelInfo().sampleSize,
      isolationForestTrainedOn: isolationForest.getModelInfo().trainedOn,
      randomForestTrees: rulPredictor.getModelInfo().trees,
      randomForestTrainedOn: rulPredictor.getModelInfo().trainedOn,
      runtimeNote:
        'Active ML runs natively as TypeScript Isolation Forest & Random Forest Regressor ensembles inside Node.js. Equivalent Python Scikit-learn scripts are provided in /ml_service for offline parity.',
    },
    alertStats: getAlertStats(),
  };
}

function processTick(): void {
  if (simulatorState !== SimulatorState.RUNNING) return;
  if (!activeMission || activeMission.status !== 'ACTIVE') {
    startNewMission('Live Monitoring Session', simulator.getScenario());
  }

  const rawRecord = simulator.generateNextTick();
  const edgeRes = edgeNode.ingest(rawRecord, engine);
  if (edgeRes.syncLog) {
    db.insertSyncRecord(edgeRes.syncLog);
  }
  if (edgeRes.duplicateSkipped) {
    broadcast('snapshot', buildSnapshot());
    return;
  }

  const rec = edgeRes.processed;

  // Update active mission telemetry counter regardless of cloud connectivity
  if (activeMission) {
    activeMission.sampleCount += 1;
    activeMission.durationSec = Math.max(
      activeMission.durationSec + 1,
      Math.round((Date.now() - Date.parse(activeMission.startedAt)) / 1000)
    );
  }

  if (edgeRes.buffered) {
    // Cloud is offline — do NOT sync to cloud Digital Twin or DB telemetry yet!
    // Emit edge telemetry preview update via WS so UI visibly shows offline buffering.
    broadcast('snapshot', {
      ...buildSnapshot(),
      latestTelemetry: rec,
    });
    return;
  }

  // Online: persist record to cloud store with deduplication
  rec.syncedToCloud = true;
  const inserted = db.insertTelemetry(rec);
  if (!inserted) {
    db.insertSyncRecord({
      id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: new Date().toISOString(),
      eventType: 'DUPLICATE_SKIPPED',
      recordsProcessed: 0,
      duplicatesSkipped: 1,
      bufferSizeAfter: edgeNode.getStatus().bufferSize,
      message: `Cloud rejected duplicate frame ${rec.id}.`,
    });
    return;
  }

  edgeNode.markDirectSynced(10 + Math.floor(Math.random() * 14));

  // Synchronize Digital Twin
  const twinState = twinEngine.synchronize(rec, engine, edgeNode.getStatus().lastLatencyMs);
  db.insertTwinState(twinState);

  if (activeMission) {
    activeMission.finalHealth = twinState.healthScore;
  }

  // Evaluate ML Isolation Forest + Physics Residual + Threshold detectors
  const currentConfig = db.getConfig();
  const evalResult = isolationForest.evaluate(rec, twinState, engine, currentConfig.anomalyScoreThreshold);

  if (evalResult.events.length > 0) {
    for (const ev of evalResult.events) {
      const saved = db.insertAnomaly(ev);
      if (saved && activeMission) {
        activeMission.anomalyCount += 1;
      }
    }

    // Generate automatic advisory at most once every 18 seconds on severe anomalies
    const serious = evalResult.events.find(
      (e) => e.severity === AnomalySeverity.HIGH || e.severity === AnomalySeverity.CRITICAL
    );
    if (serious && Date.now() - lastAdvisoryAt > 18_000) {
      lastAdvisoryAt = Date.now();
      const rulForAdv = db.getRulPredictions(1)[0] ?? null;
      void generateMaintenanceAdvisory(
        {
          twin: twinState,
          rul: rulForAdv,
          anomalies: evalResult.events,
          lastMission: activeMission,
        },
        serious
      ).then((adv) => {
        db.insertAdvisory(adv);
        db.insertMaintenanceRecord({
          id: `MNT-${adv.id.slice(-6)}-${Math.floor(Math.random() * 99)}`,
          createdAt: adv.timestamp,
          updatedAt: adv.timestamp,
          engineId: engine.id,
          missionId: adv.missionId,
          title: adv.title,
          subsystem: adv.affectedSubsystem,
          priority:
            adv.severity === AnomalySeverity.CRITICAL
              ? 'CRITICAL'
              : adv.severity === AnomalySeverity.HIGH
                ? 'HIGH'
                : 'MEDIUM',
          status: MaintenanceStatus.PENDING,
          recommendedAction: adv.recommendedInspection,
          evidenceSummary: adv.supportingEvidence[0] ?? adv.explanation.slice(0, 140),
          advisoryId: adv.id,
          notes: `Auto-generated from ${adv.source} maintenance advisory.`,
        });
        broadcast('advisory', adv);
      });
    }
  }

  // Update Random Forest RUL Prediction
  const recentAnoms = db.getAnomalies({ missionId: rec.missionId, limit: 20 });
  const recentRate = Math.min(1, recentAnoms.length / 20);
  const rulPred = rulPredictor.predict(rec, twinState, engine, recentRate);
  db.insertRulPrediction(rulPred);

  if (activeMission) {
    db.updateMission(activeMission.id, activeMission);
  }

  broadcast('snapshot', buildSnapshot());
}

function restartSimLoop(): void {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
  simTimer = setInterval(processTick, speedMs);
}

// Seed sample data & start initial live mission
seedSampleDataIfEmpty();
if (!activeMission) {
  startNewMission('Live Monitoring Session', config.defaultScenario);
}
// Run 1 immediate tick so Digital Twin & RUL are populated on first paint
processTick();
restartSimLoop();

// WebSocket lifecycle
wss.on('connection', (socket) => {
  wsClients.add(socket);
  socket.send(JSON.stringify({ type: 'snapshot', payload: buildSnapshot() }));
  socket.on('close', () => wsClients.delete(socket));
  socket.on('error', () => wsClients.delete(socket));
});

// ======================== REST API ROUTES ========================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'AeroTwin API',
    timestamp: new Date().toISOString(),
    wsClients: wsClients.size,
  });
});

app.get('/api/snapshot', (_req, res) => {
  res.json(buildSnapshot());
});

// Simulator controls
app.post('/api/simulator/control', (req, res) => {
  const { action, scenario, speedMs: nextSpeed, ambientTempC, altitudeM, engineLoadPct } = req.body as {
    action?: 'start' | 'pause' | 'resume' | 'stop' | 'reset';
    scenario?: SimulationScenario;
    speedMs?: number;
    ambientTempC?: number;
    altitudeM?: number;
    engineLoadPct?: number;
  };

  if (scenario && Object.values(SimulationScenario).includes(scenario)) {
    simulator.setScenario(scenario);
    if (activeMission) {
      activeMission.scenario = scenario;
      db.updateMission(activeMission.id, { scenario });
    }
  }

  if (typeof nextSpeed === 'number' && Number.isFinite(nextSpeed)) {
    speedMs = Math.max(300, Math.min(4000, Math.round(nextSpeed)));
    db.updateConfig({ simulationSpeedMs: speedMs });
    restartSimLoop();
  }

  if (ambientTempC !== undefined || altitudeM !== undefined || engineLoadPct !== undefined) {
    const patch = {
      ...(typeof ambientTempC === 'number' ? { ambientTempC } : {}),
      ...(typeof altitudeM === 'number' ? { altitudeM } : {}),
      ...(typeof engineLoadPct === 'number' ? { engineLoadPct } : {}),
    };
    simulator.updateControls(patch);
    db.updateConfig(patch);
  }

  if (action === 'start' || action === 'resume') {
    simulatorState = SimulatorState.RUNNING;
    if (!activeMission || activeMission.status !== 'ACTIVE') {
      startNewMission('Live Monitoring Session', simulator.getScenario());
    }
    processTick();
  } else if (action === 'pause') {
    simulatorState = SimulatorState.PAUSED;
  } else if (action === 'stop') {
    simulatorState = SimulatorState.STOPPED;
    if (activeMission && activeMission.status === 'ACTIVE') {
      activeMission.status = 'COMPLETED';
      activeMission.endedAt = new Date().toISOString();
      db.updateMission(activeMission.id, activeMission);
    }
  } else if (action === 'reset') {
    demoOrchestrator.stop();
    simulator.reset();
    twinEngine.reset();
    edgeNode.reset();
    simulator.setScenario(SimulationScenario.NORMAL);
    simulatorState = SimulatorState.RUNNING;
    startNewMission('Fresh Baseline Mission', SimulationScenario.NORMAL);
    processTick();
  }

  const snap = buildSnapshot();
  broadcast('snapshot', snap);
  res.json(snap);
});

// Edge & Cloud sync controls
app.get('/api/edge/status', (_req, res) => {
  res.json({
    status: edgeNode.getStatus(),
    logs: db.getSyncRecords(80),
  });
});

app.post('/api/edge/connectivity', (req, res) => {
  const { online } = req.body as { online: boolean };
  const log = edgeNode.setOnline(Boolean(online));
  db.insertSyncRecord(log);

  let flushedCount = 0;
  let duplicatesSkipped = 0;

  if (online && edgeNode.getStatus().bufferSize > 0) {
    const flushed = edgeNode.flushBufferToCloud((rec) => db.insertTelemetry(rec));
    flushedCount = flushed.syncedRecords.length;
    duplicatesSkipped = flushed.duplicatesSkipped;
    db.insertSyncRecord(flushed.syncLog);

    // Replay flushed records into cloud Digital Twin in timestamp order
    for (const rec of flushed.syncedRecords) {
      const tw = twinEngine.synchronize(rec, engine, 22);
      db.insertTwinState(tw);
      const evalRes = isolationForest.evaluate(rec, tw, engine, db.getConfig().anomalyScoreThreshold);
      for (const ev of evalRes.events) db.insertAnomaly(ev);
      if (activeMission) activeMission.finalHealth = tw.healthScore;
    }
    if (flushed.syncedRecords.length > 0 && twinEngine.getState()) {
      const last = flushed.syncedRecords[flushed.syncedRecords.length - 1];
      const rul = rulPredictor.predict(last, twinEngine.getState()!, engine, 0.25);
      db.insertRulPrediction(rul);
    }
    if (activeMission) {
      db.updateMission(activeMission.id, activeMission);
    }
  }

  const snap = buildSnapshot();
  broadcast('snapshot', snap);
  res.json({
    ok: true,
    flushedCount,
    duplicatesSkipped,
    status: edgeNode.getStatus(),
    logs: db.getSyncRecords(80),
  });
});

// Digital Twin
app.get('/api/digital-twin', (req, res) => {
  const limit = Number(req.query.limit ?? 50);
  res.json({
    current: twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null,
    history: db.getTwinStates(limit),
  });
});

// Telemetry history & CSV export
app.get('/api/telemetry', (req, res) => {
  const missionId = typeof req.query.missionId === 'string' ? req.query.missionId : undefined;
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 200;
  res.json({ records: db.getTelemetry({ missionId, from, to, limit }) });
});

app.get('/api/telemetry/export/csv', (req, res) => {
  const missionId = typeof req.query.missionId === 'string' ? req.query.missionId : undefined;
  const rows = db.getTelemetry({ missionId });
  const header = [
    'id',
    'timestamp',
    'missionId',
    'engineId',
    'scenario',
    'rpm',
    'cht_C',
    'egt_C',
    'oilPressure_bar',
    'oilTemp_C',
    'fuelFlow_Lh',
    'vibration_mms',
    'alternatorStatus',
    'alternatorVoltage_V',
    'operatingHours',
    'ambientTemp_C',
    'altitude_m',
    'engineLoad_pct',
    'edgeStatus',
    'edgeHealthScore',
    'dataSource',
  ].join(',');

  const lines = rows.map((r) => {
    const s = r.sensors;
    return [
      r.id,
      r.timestamp,
      r.missionId,
      r.engineId,
      r.scenario,
      Number.isFinite(s.rpm) ? s.rpm : '',
      Number.isFinite(s.cht) ? s.cht : '',
      Number.isFinite(s.egt) ? s.egt : '',
      Number.isFinite(s.oilPressure) ? s.oilPressure : '',
      Number.isFinite(s.oilTemp) ? s.oilTemp : '',
      Number.isFinite(s.fuelFlow) ? s.fuelFlow : '',
      Number.isFinite(s.vibration) ? s.vibration : '',
      s.alternatorStatus,
      s.alternatorVoltage,
      s.operatingHours,
      s.ambientTemp,
      s.altitude,
      s.engineLoad,
      r.edgeProcessingStatus,
      r.edgeHealthScore,
      r.dataSource,
    ].join(',');
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="aerotwin-telemetry${missionId ? `-${missionId}` : ''}.csv"`);
  res.send([header, ...lines].join('\n'));
});

// ML Fault Detection & Anomalies
app.get('/api/anomalies', (req, res) => {
  const missionId = typeof req.query.missionId === 'string' ? req.query.missionId : undefined;
  const method = typeof req.query.method === 'string' ? req.query.method : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 150;
  const latestTelemetry = db.getTelemetry({ limit: 1 })[0] ?? null;
  const latestTwin = twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null;
  const liveEval =
    latestTelemetry && latestTwin
      ? isolationForest.evaluate(latestTelemetry, latestTwin, engine, db.getConfig().anomalyScoreThreshold)
      : null;

  res.json({
    events: db.getAnomalies({ missionId, method, limit }),
    stats: getAlertStats(),
    modelInfo: isolationForest.getModelInfo(),
    liveEvaluation: liveEval
      ? {
          mlScore: liveEval.mlScore,
          mlIsAnomaly: liveEval.mlIsAnomaly,
          featureZScores: liveEval.featureZScores,
          threshold: db.getConfig().anomalyScoreThreshold,
        }
      : null,
  });
});

// RUL Predictions
app.get('/api/rul', (_req, res) => {
  res.json({
    latest: db.getRulPredictions(1)[0] ?? null,
    history: db.getRulPredictions(120),
    modelInfo: rulPredictor.getModelInfo(),
  });
});

// Missions & Replay
app.get('/api/missions', (_req, res) => {
  res.json({
    missions: db.getMissions(),
    activeMissionId: activeMission?.id ?? null,
  });
});

app.post('/api/missions', (req, res) => {
  const { name, scenario, ambientTemp, altitude, load, startImmediately } = req.body as {
    name?: string;
    scenario?: SimulationScenario;
    ambientTemp?: number;
    altitude?: number;
    load?: number;
    startImmediately?: boolean;
  };

  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Mission name is required.' });
    return;
  }
  const chosenScenario =
    scenario && Object.values(SimulationScenario).includes(scenario) ? scenario : SimulationScenario.NORMAL;

  const created = startNewMission(name.trim(), chosenScenario, ambientTemp, altitude, load);
  if (startImmediately !== false) {
    simulatorState = SimulatorState.RUNNING;
    processTick();
  }
  broadcast('snapshot', buildSnapshot());
  res.status(201).json({ mission: created });
});

app.post('/api/missions/:id/stop', (req, res) => {
  const mission = db.getMission(req.params.id);
  if (!mission) {
    res.status(404).json({ error: 'Mission not found.' });
    return;
  }
  mission.status = 'COMPLETED';
  mission.endedAt = new Date().toISOString();
  db.updateMission(mission.id, mission);
  if (activeMission?.id === mission.id) {
    simulatorState = SimulatorState.STOPPED;
  }
  broadcast('snapshot', buildSnapshot());
  res.json({ mission });
});

app.get('/api/missions/:id/replay', (req, res) => {
  const mission = db.getMission(req.params.id);
  if (!mission) {
    res.status(404).json({ error: 'Mission not found.' });
    return;
  }
  const records = db.getTelemetry({ missionId: mission.id, limit: 500 });
  const anomalies = db.getAnomalies({ missionId: mission.id, limit: 200 });
  res.json({ mission, records, anomalies });
});

// Maintenance & AI Advisory
app.get('/api/maintenance', (_req, res) => {
  res.json({
    records: db.getMaintenanceRecords(),
    advisories: db.getAdvisories(40),
  });
});

app.patch('/api/maintenance/:id', (req, res) => {
  const { status, notes } = req.body as { status?: MaintenanceStatus; notes?: string };
  const patch: Partial<MaintenanceRecord> = {};
  if (status && Object.values(MaintenanceStatus).includes(status)) patch.status = status;
  if (typeof notes === 'string') patch.notes = notes;
  const updated = db.updateMaintenanceRecord(req.params.id, patch);
  if (!updated) {
    res.status(404).json({ error: 'Maintenance record not found.' });
    return;
  }
  res.json({ record: updated });
});

app.post('/api/advisory/generate', async (_req, res) => {
  try {
    const adv = await generateMaintenanceAdvisory({
      twin: twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null,
      rul: db.getRulPredictions(1)[0] ?? null,
      anomalies: db.getAnomalies({ limit: 8 }),
      lastMission: activeMission ?? db.getMissions()[0] ?? null,
    });
    db.insertAdvisory(adv);
    db.insertMaintenanceRecord({
      id: `MNT-${Date.now().toString(36).toUpperCase()}`,
      createdAt: adv.timestamp,
      updatedAt: adv.timestamp,
      engineId: engine.id,
      missionId: adv.missionId,
      title: adv.title,
      subsystem: adv.affectedSubsystem,
      priority:
        adv.severity === AnomalySeverity.CRITICAL
          ? 'CRITICAL'
          : adv.severity === AnomalySeverity.HIGH
            ? 'HIGH'
            : adv.severity === AnomalySeverity.MEDIUM
              ? 'MEDIUM'
              : 'LOW',
      status: MaintenanceStatus.PENDING,
      recommendedAction: adv.recommendedInspection,
      evidenceSummary: adv.supportingEvidence[0] ?? adv.explanation.slice(0, 140),
      advisoryId: adv.id,
      notes: `Generated on demand via ${adv.source}.`,
    });
    broadcast('advisory', adv);
    res.json({ advisory: adv });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate advisory.' });
  }
});

app.post('/api/advisory/chat', async (req, res) => {
  const { question } = req.body as { question?: string };
  if (!question || !question.trim()) {
    res.status(400).json({ error: 'Question text is required.' });
    return;
  }
  try {
    const result = await answerAssistantQuestion(question.trim(), {
      twin: twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null,
      rul: db.getRulPredictions(1)[0] ?? null,
      anomalies: db.getAnomalies({ limit: 10 }),
      lastMission: activeMission ?? db.getMissions()[0] ?? null,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Advisory chat failed.' });
  }
});

// Hackathon Demonstration Mode
app.post('/api/demo/start', (_req, res) => {
  demoOrchestrator.start({
    initializeHealthy: () => {
      simulator.reset();
      twinEngine.reset();
      edgeNode.reset();
      simulator.updateControls({ ambientTempC: 22, altitudeM: 1200, engineLoadPct: 66 });
      speedMs = 850;
      restartSimLoop();
      simulatorState = SimulatorState.RUNNING;
      startNewMission('SHORE 2026 Live Demo Run', SimulationScenario.NORMAL, 22, 1200, 66);
      processTick();
    },
    setScenario: (sc) => {
      simulator.setScenario(sc);
      if (activeMission) {
        activeMission.scenario = sc;
        db.updateMission(activeMission.id, { scenario: sc });
      }
    },
    setCloudOnline: (online) => {
      const log = edgeNode.setOnline(online);
      db.insertSyncRecord(log);
      if (online && edgeNode.getStatus().bufferSize > 0) {
        const flushed = edgeNode.flushBufferToCloud((rec) => db.insertTelemetry(rec));
        db.insertSyncRecord(flushed.syncLog);
        for (const rec of flushed.syncedRecords) {
          const tw = twinEngine.synchronize(rec, engine, 20);
          db.insertTwinState(tw);
          const evs = isolationForest.evaluate(rec, tw, engine, db.getConfig().anomalyScoreThreshold).events;
          for (const ev of evs) db.insertAnomaly(ev);
        }
      }
    },
    generateAdvisory: async () => {
      const adv = await generateMaintenanceAdvisory({
        twin: twinEngine.getState() ?? db.getTwinStates(1)[0] ?? null,
        rul: db.getRulPredictions(1)[0] ?? null,
        anomalies: db.getAnomalies({ limit: 8 }),
        lastMission: activeMission,
      });
      db.insertAdvisory(adv);
      broadcast('advisory', adv);
    },
    saveAndFinalizeDemoMission: () => {
      if (activeMission) {
        activeMission.status = 'COMPLETED';
        activeMission.endedAt = new Date().toISOString();
        activeMission.notes = 'Completed repeatable SHORE Hackathon 2026 demonstration walkthrough.';
        db.updateMission(activeMission.id, activeMission);
      }
      db.saveImmediate();
    },
    onUpdate: () => {
      broadcast('snapshot', buildSnapshot());
    },
  });
  res.json({ ok: true, demo: demoOrchestrator.getStatus() });
});

app.post('/api/demo/stop', (_req, res) => {
  demoOrchestrator.stop();
  broadcast('snapshot', buildSnapshot());
  res.json({ ok: true, demo: demoOrchestrator.getStatus() });
});

// Settings & Database inspection
app.get('/api/settings', (_req, res) => {
  res.json({
    config: db.getConfig(),
    engine: db.getEngine(),
    storage: db.getStorageSummary(),
  });
});

app.patch('/api/settings', (req, res) => {
  const { config: configPatch, engine: enginePatch } = req.body as {
    config?: Partial<SystemConfiguration>;
    engine?: Partial<typeof engine>;
  };

  if (configPatch) {
    const updated = db.updateConfig(configPatch);
    if (typeof configPatch.simulationSpeedMs === 'number') {
      speedMs = Math.max(300, Math.min(4000, Math.round(configPatch.simulationSpeedMs)));
      restartSimLoop();
    }
    if (configPatch.edgeNodeId || configPatch.edgeBufferCapacity) {
      edgeNode.configure(updated.edgeNodeId, updated.edgeBufferCapacity);
    }
    simulator.updateControls({
      ambientTempC: updated.ambientTempC,
      altitudeM: updated.altitudeM,
      engineLoadPct: updated.engineLoadPct,
      noiseScale: updated.sensorNoiseScale,
    });
  }

  if (enginePatch) {
    db.updateEngine(enginePatch);
  }

  broadcast('snapshot', buildSnapshot());
  res.json({
    config: db.getConfig(),
    engine: db.getEngine(),
    storage: db.getStorageSummary(),
  });
});

app.get('/api/database/export', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="aerotwin-database-export.json"');
  res.send(JSON.stringify(db.exportAllJson(), null, 2));
});

// Vite dev middleware or static dist serving
async function startServer(): Promise<void> {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[AeroTwin] Server running at http://localhost:${PORT} (WebSocket at /ws)`);
  });
}

void startServer();
