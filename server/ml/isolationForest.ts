import {
  AnomalyEvent,
  AnomalyMethod,
  AnomalySeverity,
  DigitalTwinState,
  EngineProfile,
  TelemetryRecord,
} from '../../shared/types.ts';
import { computeExpectedParameters } from '../digitalTwin.ts';

interface ITreeNode {
  leaf: boolean;
  size: number;
  featureIndex?: number;
  splitValue?: number;
  left?: ITreeNode;
  right?: ITreeNode;
}

const FEATURE_NAMES = [
  'RPM Residual',
  'CHT (°C)',
  'CHT Residual',
  'EGT Residual',
  'Oil Pressure (bar)',
  'Oil Pressure Residual',
  'Oil Temp Residual',
  'Fuel Flow Residual',
  'Vibration (mm/s)',
  'Vibration Residual',
] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Average path length of unsuccessful search in a Binary Search Tree of n elements.
 * Standard Isolation Forest normalization constant (Liu et al., 2008).
 */
function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const euler = 0.5772156649;
  return 2 * (Math.log(n - 1) + euler) - (2 * (n - 1)) / n;
}

export class IsolationForestDetector {
  private trees: ITreeNode[] = [];
  private numTrees = 64;
  private subsampleSize = 128;
  private maxDepth = Math.ceil(Math.log2(128));
  private means: number[] = [];
  private stds: number[] = [];
  private trainingCount = 0;

  constructor(seed = 2026047) {
    this.trainOnSyntheticNormal(seed);
  }

  public getModelInfo() {
    return {
      trees: this.numTrees,
      sampleSize: this.subsampleSize,
      trainedOn: this.trainingCount,
      features: [...FEATURE_NAMES],
    };
  }

  private buildTree(data: number[][], depth: number, rand: () => number): ITreeNode {
    if (depth >= this.maxDepth || data.length <= 1) {
      return { leaf: true, size: data.length };
    }
    const dim = data[0].length;
    const featureIndex = Math.floor(rand() * dim);
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < data.length; i++) {
      const v = data[i][featureIndex];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal - minVal < 1e-6) {
      return { leaf: true, size: data.length };
    }
    const splitValue = minVal + rand() * (maxVal - minVal);
    const leftData: number[][] = [];
    const rightData: number[][] = [];
    for (let i = 0; i < data.length; i++) {
      if (data[i][featureIndex] < splitValue) {
        leftData.push(data[i]);
      } else {
        rightData.push(data[i]);
      }
    }
    if (leftData.length === 0 || rightData.length === 0) {
      return { leaf: true, size: data.length };
    }
    return {
      leaf: false,
      size: data.length,
      featureIndex,
      splitValue,
      left: this.buildTree(leftData, depth + 1, rand),
      right: this.buildTree(rightData, depth + 1, rand),
    };
  }

  private pathLength(point: number[], node: ITreeNode, currentDepth: number): number {
    if (node.leaf || node.featureIndex === undefined || node.splitValue === undefined) {
      return currentDepth + cFactor(node.size);
    }
    if (point[node.featureIndex] < node.splitValue) {
      return this.pathLength(point, node.left!, currentDepth + 1);
    }
    return this.pathLength(point, node.right!, currentDepth + 1);
  }

  /**
   * Trains Isolation Forest on reproducible synthetic normal operating envelopes.
   */
  public trainOnSyntheticNormal(seed = 2026047): void {
    const rand = mulberry32(seed);
    const samples: number[][] = [];
    const nSamples = 640;

    for (let i = 0; i < nSamples; i++) {
      const load = 30 + rand() * 62;
      const altitude = 200 + rand() * 3400;
      const ambient = 5 + rand() * 32;
      const expected = computeExpectedParameters(load, altitude, ambient);

      const rpmNoise = gaussian(rand) * 55;
      const chtNoise = gaussian(rand) * 3.8;
      const egtNoise = gaussian(rand) * 9.5;
      const oilPressNoise = gaussian(rand) * 0.14;
      const oilTempNoise = gaussian(rand) * 2.5;
      const fuelNoise = gaussian(rand) * 0.55;
      const vibNoise = gaussian(rand) * 0.24;

      samples.push([
        rpmNoise,
        expected.cht + chtNoise,
        chtNoise,
        egtNoise,
        expected.oilPressure + oilPressNoise,
        oilPressNoise,
        oilTempNoise,
        fuelNoise,
        Math.max(0.5, expected.vibration + vibNoise),
        vibNoise,
      ]);
    }

    this.trainingCount = samples.length;
    const dims = FEATURE_NAMES.length;
    this.means = new Array(dims).fill(0);
    this.stds = new Array(dims).fill(0);

    for (const row of samples) {
      for (let d = 0; d < dims; d++) this.means[d] += row[d];
    }
    for (let d = 0; d < dims; d++) this.means[d] /= samples.length;

    for (const row of samples) {
      for (let d = 0; d < dims; d++) {
        const diff = row[d] - this.means[d];
        this.stds[d] += diff * diff;
      }
    }
    for (let d = 0; d < dims; d++) {
      this.stds[d] = Math.max(1e-4, Math.sqrt(this.stds[d] / samples.length));
    }

    const standardized = samples.map((row) => row.map((v, d) => (v - this.means[d]) / this.stds[d]));

    this.trees = [];
    for (let t = 0; t < this.numTrees; t++) {
      const subset: number[][] = [];
      for (let k = 0; k < this.subsampleSize; k++) {
        subset.push(standardized[Math.floor(rand() * standardized.length)]);
      }
      this.trees.push(this.buildTree(subset, 0, rand));
    }
  }

  public scoreVector(rawVector: number[]): {
    score: number;
    dominantFeatureIndex: number;
    dominantZ: number;
    featureZScores: Array<{ feature: string; zScore: number }>;
  } {
    const stdVec = rawVector.map((v, d) => (Number.isFinite(v) ? (v - this.means[d]) / this.stds[d] : 0));
    let avgPath = 0;
    for (const tree of this.trees) {
      avgPath += this.pathLength(stdVec, tree, 0);
    }
    avgPath /= this.trees.length;
    const score = Math.pow(2, -avgPath / cFactor(this.subsampleSize));

    let dominantFeatureIndex = 0;
    let dominantZ = 0;
    const featureZScores = stdVec.map((z, idx) => {
      const absZ = Math.abs(z);
      if (absZ > dominantZ) {
        dominantZ = absZ;
        dominantFeatureIndex = idx;
      }
      return { feature: FEATURE_NAMES[idx], zScore: Math.round(z * 100) / 100 };
    });

    return {
      score: Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000,
      dominantFeatureIndex,
      dominantZ: Math.round(dominantZ * 100) / 100,
      featureZScores,
    };
  }

  public evaluate(
    telemetry: TelemetryRecord,
    twin: DigitalTwinState,
    engine: EngineProfile,
    scoreThreshold = 0.56
  ): {
    mlScore: number;
    mlIsAnomaly: boolean;
    events: AnomalyEvent[];
    featureZScores: Array<{ feature: string; zScore: number }>;
  } {
    const s = telemetry.sensors;
    const r = twin.residuals;
    const vector = [
      r.rpm,
      s.cht,
      r.cht,
      r.egt,
      s.oilPressure,
      r.oilPressure,
      r.oilTemp,
      r.fuelFlow,
      s.vibration,
      r.vibration,
    ];

    const { score, dominantFeatureIndex, dominantZ, featureZScores } = this.scoreVector(vector);
    const events: AnomalyEvent[] = [];
    const ts = telemetry.timestamp;

    // 1. Isolation Forest ML anomaly classification
    const mlIsAnomaly = score >= scoreThreshold;
    if (mlIsAnomaly) {
      const sev =
        score >= 0.78
          ? AnomalySeverity.CRITICAL
          : score >= 0.7
            ? AnomalySeverity.HIGH
            : AnomalySeverity.MEDIUM;
      const featName = FEATURE_NAMES[dominantFeatureIndex];
      const obsMap: Record<number, number> = {
        0: s.rpm,
        1: s.cht,
        2: s.cht,
        3: s.egt,
        4: s.oilPressure,
        5: s.oilPressure,
        6: s.oilTemp,
        7: s.fuelFlow,
        8: s.vibration,
        9: s.vibration,
      };
      const expMap: Record<number, number> = {
        0: twin.expected.rpm,
        1: twin.expected.cht,
        2: twin.expected.cht,
        3: twin.expected.egt,
        4: twin.expected.oilPressure,
        5: twin.expected.oilPressure,
        6: twin.expected.oilTemp,
        7: twin.expected.fuelFlow,
        8: twin.expected.vibration,
        9: twin.expected.vibration,
      };

      events.push({
        id: `ANM-IF-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.ISOLATION_FOREST,
        severity: sev,
        score,
        isAnomaly: true,
        affectedSensor: featName,
        observedValue: obsMap[dominantFeatureIndex] ?? null,
        expectedValue: expMap[dominantFeatureIndex] ?? null,
        classificationLabel: 'ABNORMAL',
        summary: `Isolation Forest score ${score.toFixed(3)} exceeded ${scoreThreshold.toFixed(2)} (largest normalized shift: ${featName}, |z|=${dominantZ.toFixed(1)}). Indicates statistical deviation from synthetic normal envelope, not a confirmed mechanical fault.`,
      });
    }

    // 2. Physics-model residual anomaly check (catches drifting behavior BEFORE crossing static thresholds)
    const residualChecks: Array<{ sensor: string; norm: number; obs: number; exp: number; unit: string }> = [
      { sensor: 'CHT', norm: twin.normalizedResiduals.cht, obs: s.cht, exp: twin.expected.cht, unit: '°C' },
      { sensor: 'EGT', norm: twin.normalizedResiduals.egt, obs: s.egt, exp: twin.expected.egt, unit: '°C' },
      { sensor: 'Oil Pressure', norm: -twin.normalizedResiduals.oilPressure, obs: s.oilPressure, exp: twin.expected.oilPressure, unit: 'bar' },
      { sensor: 'Oil Temperature', norm: twin.normalizedResiduals.oilTemp, obs: s.oilTemp, exp: twin.expected.oilTemp, unit: '°C' },
      { sensor: 'Vibration', norm: twin.normalizedResiduals.vibration, obs: s.vibration, exp: twin.expected.vibration, unit: 'mm/s' },
    ];
    const worstRes = residualChecks.reduce((best, cur) => (cur.norm > best.norm ? cur : best), residualChecks[0]);
    if (worstRes.norm >= 1.35 && Number.isFinite(worstRes.obs)) {
      const sev = worstRes.norm >= 2.6 ? AnomalySeverity.CRITICAL : worstRes.norm >= 1.9 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM;
      events.push({
        id: `ANM-RES-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.PHYSICS_RESIDUAL,
        severity: sev,
        score: Math.min(1, Math.round((worstRes.norm / 3.5) * 1000) / 1000),
        isAnomaly: true,
        affectedSensor: worstRes.sensor,
        observedValue: worstRes.obs,
        expectedValue: worstRes.exp,
        classificationLabel: 'ABNORMAL',
        summary: `Physics-model residual on ${worstRes.sensor}: observed ${worstRes.obs} ${worstRes.unit} vs expected ${worstRes.exp} ${worstRes.unit} (${worstRes.norm.toFixed(2)}σ departure from simplified Twin model).`,
      });
    }

    // 3. Conventional threshold-based alarms (baseline comparison)
    const lim = engine.nominalLimits;
    if (Number.isFinite(s.cht) && s.cht >= lim.chtWarn) {
      const crit = s.cht >= lim.chtCrit;
      events.push({
        id: `ANM-THR-CHT-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.THRESHOLD,
        severity: crit ? AnomalySeverity.CRITICAL : AnomalySeverity.MEDIUM,
        score: Math.min(1, Math.round((s.cht / lim.chtCrit) * 1000) / 1000),
        isAnomaly: true,
        affectedSensor: 'CHT',
        observedValue: s.cht,
        expectedValue: crit ? lim.chtCrit : lim.chtWarn,
        classificationLabel: 'ABNORMAL',
        summary: `Threshold alarm: CHT ${s.cht} °C crossed synthetic ${crit ? 'critical' : 'warning'} limit (${crit ? lim.chtCrit : lim.chtWarn} °C).`,
      });
    }
    if (Number.isFinite(s.oilPressure) && s.oilPressure <= lim.oilPressLowWarn) {
      const crit = s.oilPressure <= lim.oilPressLowCrit;
      events.push({
        id: `ANM-THR-OIL-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.THRESHOLD,
        severity: crit ? AnomalySeverity.CRITICAL : AnomalySeverity.HIGH,
        score: Math.min(1, Math.round(((lim.oilPressLowWarn - s.oilPressure + 0.5) / 1.5) * 1000) / 1000),
        isAnomaly: true,
        affectedSensor: 'Oil Pressure',
        observedValue: s.oilPressure,
        expectedValue: crit ? lim.oilPressLowCrit : lim.oilPressLowWarn,
        classificationLabel: 'ABNORMAL',
        summary: `Threshold alarm: Oil Pressure ${s.oilPressure} bar fell below synthetic ${crit ? 'critical' : 'warning'} floor (${crit ? lim.oilPressLowCrit : lim.oilPressLowWarn} bar).`,
      });
    }
    if (Number.isFinite(s.vibration) && s.vibration >= lim.vibrationWarn) {
      const crit = s.vibration >= lim.vibrationCrit;
      events.push({
        id: `ANM-THR-VIB-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.THRESHOLD,
        severity: crit ? AnomalySeverity.CRITICAL : AnomalySeverity.MEDIUM,
        score: Math.min(1, Math.round((s.vibration / lim.vibrationCrit) * 1000) / 1000),
        isAnomaly: true,
        affectedSensor: 'Vibration',
        observedValue: s.vibration,
        expectedValue: crit ? lim.vibrationCrit : lim.vibrationWarn,
        classificationLabel: 'ABNORMAL',
        summary: `Threshold alarm: RMS Vibration ${s.vibration} mm/s crossed synthetic ${crit ? 'critical' : 'warning'} limit (${crit ? lim.vibrationCrit : lim.vibrationWarn} mm/s).`,
      });
    }
    if (!telemetry.validity.isValid) {
      events.push({
        id: `ANM-THR-SNS-${telemetry.id}`,
        timestamp: ts,
        missionId: telemetry.missionId,
        engineId: engine.id,
        telemetryId: telemetry.id,
        method: AnomalyMethod.THRESHOLD,
        severity: AnomalySeverity.MEDIUM,
        score: 0.72,
        isAnomaly: true,
        affectedSensor: telemetry.validity.missingFields[0] || telemetry.validity.frozenFields[0] || 'Telemetry Bus',
        observedValue: null,
        expectedValue: null,
        classificationLabel: 'ABNORMAL',
        summary: `Sensor validity flag: ${telemetry.validity.notes.join('; ')}.`,
      });
    }

    return { mlScore: score, mlIsAnomaly, events, featureZScores };
  }
}
