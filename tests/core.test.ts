import assert from 'node:assert/strict';
import test from 'node:test';
import { SimulationScenario } from '../shared/types.ts';
import { AeroTwinDatabase, DEFAULT_ENGINE } from '../server/database.ts';
import { DigitalTwinEngine, computeExpectedParameters } from '../server/digitalTwin.ts';
import { EdgeProcessorNode } from '../server/edgeProcessor.ts';
import { EngineTelemetrySimulator, buildSampleMissions } from '../server/simulator.ts';
import { IsolationForestDetector } from '../server/ml/isolationForest.ts';
import { RandomForestRulPredictor } from '../server/ml/randomForestRul.ts';

test('1. Telemetry generation produces consistent parameters and injects sensor faults', () => {
  const sim = new EngineTelemetrySimulator(DEFAULT_ENGINE, {
    ambientTempC: 22,
    altitudeM: 1200,
    engineLoadPct: 68,
    noiseScale: 0.8,
  });
  sim.setMission('MSN-TEST-1', SimulationScenario.NORMAL, true);
  const rec = sim.generateNextTick();
  assert.equal(rec.dataSource, 'SIMULATED');
  assert.equal(rec.missionId, 'MSN-TEST-1');
  assert.ok(Number.isFinite(rec.sensors.rpm) && rec.sensors.rpm > 2000);
  assert.ok(Number.isFinite(rec.sensors.cht) && rec.sensors.cht > 100);
  assert.ok(Number.isFinite(rec.sensors.oilPressure) && rec.sensors.oilPressure > 1.5);

  // Verify environmental scenario modulates altitude/temp/load
  sim.setMission('MSN-TEST-ENV', SimulationScenario.ENVIRONMENTAL, true);
  const env1 = sim.generateNextTick();
  const env2 = sim.generateNextTick();
  assert.notEqual(env1.sensors.altitude, env2.sensors.altitude);
});

test('2. Digital Twin computes expected behavior, residuals, and reflects degradation', () => {
  const twin = new DigitalTwinEngine();
  const expected = computeExpectedParameters(70, 1200, 22);
  assert.ok(expected.cht > 130 && expected.cht < 200);
  assert.ok(expected.oilPressure > 2.5 && expected.oilPressure < 5.5);

  const sim = new EngineTelemetrySimulator(DEFAULT_ENGINE, {
    ambientTempC: 22,
    altitudeM: 1200,
    engineLoadPct: 70,
    noiseScale: 0.3,
  });
  sim.setMission('MSN-TWIN', SimulationScenario.NORMAL, true);
  const healthyRec = sim.generateNextTick();
  const healthyState = twin.synchronize(healthyRec, DEFAULT_ENGINE);
  assert.ok(healthyState.healthScore > 82, `Expected healthy score > 82, got ${healthyState.healthScore}`);

  // Inject thermal/lube degradation spike
  const degradedRec = sim.generateNextTick();
  degradedRec.sensors.cht = healthyState.expected.cht + 48;
  degradedRec.sensors.oilPressure = healthyState.expected.oilPressure - 1.8;
  degradedRec.sensors.vibration = healthyState.expected.vibration + 4.2;
  const degradedState = twin.synchronize(degradedRec, DEFAULT_ENGINE);

  assert.ok(degradedState.residuals.cht > 40);
  assert.ok(degradedState.healthScore < healthyState.healthScore);
  assert.ok(degradedState.thermalStress > healthyState.thermalStress);
});

test('3. Isolation Forest anomaly detection scores abnormal telemetry higher than normal', () => {
  const detector = new IsolationForestDetector(2026047);
  const twin = new DigitalTwinEngine();
  const sim = new EngineTelemetrySimulator(DEFAULT_ENGINE, {
    ambientTempC: 22,
    altitudeM: 1200,
    engineLoadPct: 68,
    noiseScale: 0.4,
  });
  sim.setMission('MSN-ML', SimulationScenario.NORMAL, true);
  const normalRec = sim.generateNextTick();
  const normalTwin = twin.synchronize(normalRec, DEFAULT_ENGINE);
  const normalEval = detector.evaluate(normalRec, normalTwin, DEFAULT_ENGINE, 0.56);

  const abnormalRec = sim.generateNextTick();
  abnormalRec.sensors.cht = normalTwin.expected.cht + 55;
  abnormalRec.sensors.egt = normalTwin.expected.egt + 120;
  abnormalRec.sensors.oilPressure = 1.4;
  abnormalRec.sensors.vibration = 7.4;
  const abnormalTwin = twin.synchronize(abnormalRec, DEFAULT_ENGINE);
  const abnormalEval = detector.evaluate(abnormalRec, abnormalTwin, DEFAULT_ENGINE, 0.56);

  assert.ok(abnormalEval.mlScore > normalEval.mlScore, `Expected abnormal (${abnormalEval.mlScore}) > normal (${normalEval.mlScore})`);
  assert.equal(abnormalEval.mlIsAnomaly, true);
  assert.ok(abnormalEval.events.some((e) => e.method === 'ISOLATION_FOREST'));
  assert.ok(abnormalEval.events.some((e) => e.method === 'PHYSICS_RESIDUAL'));
  assert.ok(abnormalEval.events.some((e) => e.method === 'THRESHOLD'));
});

test('4. Random Forest RUL Regressor produces lower RUL for degraded engine state', () => {
  const predictor = new RandomForestRulPredictor(2026999);
  const twin = new DigitalTwinEngine();
  const sim = new EngineTelemetrySimulator(DEFAULT_ENGINE, {
    ambientTempC: 22,
    altitudeM: 1200,
    engineLoadPct: 68,
    noiseScale: 0.3,
  });
  sim.setMission('MSN-RUL', SimulationScenario.NORMAL, true);
  const freshRec = sim.generateNextTick();
  freshRec.sensors.operatingHours = 300;
  const freshTwin = twin.synchronize(freshRec, DEFAULT_ENGINE);
  const freshRul = predictor.predict(freshRec, freshTwin, DEFAULT_ENGINE, 0.02);

  const wornRec = sim.generateNextTick();
  wornRec.sensors.operatingHours = 560;
  wornRec.sensors.cht = 212;
  wornRec.sensors.egt = 840;
  wornRec.sensors.oilPressure = 1.8;
  wornRec.sensors.vibration = 6.9;
  const wornTwin = twin.synchronize(wornRec, DEFAULT_ENGINE);
  const wornRul = predictor.predict(wornRec, wornTwin, DEFAULT_ENGINE, 0.85);

  assert.ok(freshRul.estimatedRulHours > wornRul.estimatedRulHours, `Expected fresh RUL (${freshRul.estimatedRulHours}) > worn RUL (${wornRul.estimatedRulHours})`);
  assert.ok(freshRul.uncertaintyHours >= 4.5);
  assert.equal(freshRul.dataOriginLabel, 'SYNTHETIC_TRAINING_AND_PREDICTION');
});

test('5. Edge offline buffering and cloud synchronization prevent duplicates', () => {
  const edge = new EdgeProcessorNode('EDGE-TEST-01', 50);
  const db = new AeroTwinDatabase(undefined, false);
  const sim = new EngineTelemetrySimulator(DEFAULT_ENGINE, {
    ambientTempC: 22,
    altitudeM: 1000,
    engineLoadPct: 65,
    noiseScale: 0.5,
  });
  sim.setMission('MSN-SYNC', SimulationScenario.NORMAL, true);

  // Switch offline
  edge.setOnline(false);
  const r1 = sim.generateNextTick('2026-12-18T10:00:01.000Z');
  const r2 = sim.generateNextTick('2026-12-18T10:00:02.000Z');
  const r3 = sim.generateNextTick('2026-12-18T10:00:03.000Z');

  edge.ingest(r2, DEFAULT_ENGINE); // intentionally out of order
  edge.ingest(r1, DEFAULT_ENGINE);
  edge.ingest(r3, DEFAULT_ENGINE);

  // Duplicate ID at edge should be rejected
  const dupRes = edge.ingest(r1, DEFAULT_ENGINE);
  assert.equal(dupRes.duplicateSkipped, true);
  assert.equal(edge.getStatus().bufferSize, 3);

  // Restore connectivity and flush in timestamp order
  edge.setOnline(true);
  const flush = edge.flushBufferToCloud((rec) => db.insertTelemetry(rec));
  assert.equal(flush.syncedRecords.length, 3);
  assert.equal(edge.getStatus().bufferSize, 0);
  assert.equal(flush.syncedRecords[0].timestamp, '2026-12-18T10:00:01.000Z');
  assert.equal(flush.syncedRecords[2].timestamp, '2026-12-18T10:00:03.000Z');

  // Re-inserting same record into cloud DB must be rejected
  assert.equal(db.insertTelemetry(r1), false);
});

test('6. Sample mission seeding produces valid chronological mission replay sequences', () => {
  const samples = buildSampleMissions(DEFAULT_ENGINE);
  assert.equal(samples.length, 4);
  for (const s of samples) {
    assert.ok(s.records.length >= 30);
    for (let i = 1; i < s.records.length; i++) {
      assert.ok(
        Date.parse(s.records[i].timestamp) >= Date.parse(s.records[i - 1].timestamp),
        'Replay records must be ordered chronologically'
      );
    }
  }
});
