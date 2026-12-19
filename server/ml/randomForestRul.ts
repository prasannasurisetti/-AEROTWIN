import { DigitalTwinState, EngineProfile, RulPrediction, TelemetryRecord } from '../../shared/types.ts';

interface RTreeNode {
  leaf: boolean;
  value: number;
  featureIndex?: number;
  threshold?: number;
  left?: RTreeNode;
  right?: RTreeNode;
}

const RUL_FEATURES = [
  'Operating Hours',
  'CHT Trend (°C)',
  'EGT Trend (°C)',
  'Oil Pressure Margin (bar)',
  'Vibration RMS (mm/s)',
  'Fuel Flow Residual (L/h)',
  'Anomaly Density',
  'Twin Degradation Index',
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

function variance(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  const mean = sum / values.length;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return sq / values.length;
}

/**
 * Genuine Random Forest Regressor trained on reproducible synthetic aero piston degradation trajectories.
 * Outputs estimated remaining useful life (hours) and ensemble tree uncertainty (standard deviation).
 * Synthetic demonstration model — NOT validated on certified flight fleet maintenance intervals.
 */
export class RandomForestRulPredictor {
  private trees: RTreeNode[] = [];
  private numTrees = 24;
  private maxDepth = 8;
  private minSamplesSplit = 8;
  private trainingCount = 0;
  private featureMeans: number[] = [];

  constructor(seed = 2026999) {
    this.trainOnSyntheticDegradation(seed);
  }

  public getModelInfo() {
    return {
      trees: this.numTrees,
      trainedOn: this.trainingCount,
      features: [...RUL_FEATURES],
    };
  }

  private buildTree(
    rows: number[][],
    targets: number[],
    depth: number,
    rand: () => number
  ): RTreeNode {
    const meanVal = targets.reduce((a, b) => a + b, 0) / Math.max(1, targets.length);
    if (depth >= this.maxDepth || rows.length < this.minSamplesSplit || variance(targets) < 12) {
      return { leaf: true, value: meanVal };
    }

    const numFeatures = rows[0].length;
    const candidateFeatures: number[] = [];
    const pool = Array.from({ length: numFeatures }, (_, i) => i);
    const mTry = Math.max(2, Math.floor(Math.sqrt(numFeatures)) + 1);
    for (let i = 0; i < mTry && pool.length > 0; i++) {
      const idx = Math.floor(rand() * pool.length);
      candidateFeatures.push(pool.splice(idx, 1)[0]);
    }

    let bestScore = Infinity;
    let bestFeature = -1;
    let bestThreshold = 0;
    let bestLeftIdx: number[] = [];
    let bestRightIdx: number[] = [];

    for (const f of candidateFeatures) {
      const vals = rows.map((r) => r[f]).sort((a, b) => a - b);
      // Sample up to 8 quantile thresholds for fast deterministic training
      for (let q = 1; q <= 7; q++) {
        const threshold = vals[Math.floor((q / 8) * (vals.length - 1))];
        const leftIdx: number[] = [];
        const rightIdx: number[] = [];
        const leftY: number[] = [];
        const rightY: number[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (rows[i][f] <= threshold) {
            leftIdx.push(i);
            leftY.push(targets[i]);
          } else {
            rightIdx.push(i);
            rightY.push(targets[i]);
          }
        }
        if (leftIdx.length < 3 || rightIdx.length < 3) continue;
        const score =
          (leftIdx.length / rows.length) * variance(leftY) +
          (rightIdx.length / rows.length) * variance(rightY);
        if (score < bestScore) {
          bestScore = score;
          bestFeature = f;
          bestThreshold = threshold;
          bestLeftIdx = leftIdx;
          bestRightIdx = rightIdx;
        }
      }
    }

    if (bestFeature === -1) {
      return { leaf: true, value: meanVal };
    }

    return {
      leaf: false,
      value: meanVal,
      featureIndex: bestFeature,
      threshold: bestThreshold,
      left: this.buildTree(
        bestLeftIdx.map((i) => rows[i]),
        bestLeftIdx.map((i) => targets[i]),
        depth + 1,
        rand
      ),
      right: this.buildTree(
        bestRightIdx.map((i) => rows[i]),
        bestRightIdx.map((i) => targets[i]),
        depth + 1,
        rand
      ),
    };
  }

  private predictTree(node: RTreeNode, x: number[]): number {
    if (node.leaf || node.featureIndex === undefined || node.threshold === undefined) {
      return node.value;
    }
    return x[node.featureIndex] <= node.threshold
      ? this.predictTree(node.left!, x)
      : this.predictTree(node.right!, x);
  }

  /**
   * Creates 36 synthetic run-to-degradation engine trajectories (total 720 samples)
   * spanning thermal, lubrication, vibration, and combined wear progression.
   */
  public trainOnSyntheticDegradation(seed = 2026999): void {
    const rand = mulberry32(seed);
    const rows: number[][] = [];
    const targets: number[] = [];

    for (let traj = 0; traj < 36; traj++) {
      const startHours = 280 + rand() * 240;
      const lifeSpan = 160 + rand() * 140; // synthetic hours until overhaul threshold
      const mode = traj % 4; // 0 combined, 1 thermal, 2 lube, 3 vibration

      for (let step = 0; step < 20; step++) {
        const progress = step / 19; // 0 fresh -> 1 end-of-interval
        const accel = Math.pow(progress, 1.65);
        const remaining = Math.max(4, lifeSpan * (1 - progress));
        const opHours = startHours + lifeSpan * progress;

        const thermalBias = mode === 1 ? 1.45 : mode === 0 ? 1.05 : 0.45;
        const lubeBias = mode === 2 ? 1.45 : mode === 0 ? 1.0 : 0.4;
        const vibBias = mode === 3 ? 1.45 : mode === 0 ? 1.0 : 0.4;

        const cht = 162 + accel * 48 * thermalBias + (rand() - 0.5) * 6;
        const egt = 708 + accel * 115 * thermalBias + (rand() - 0.5) * 14;
        const oilPressDrop = 0.05 + accel * 1.9 * lubeBias + (rand() - 0.5) * 0.12;
        const vib = 1.9 + accel * 5.2 * vibBias + (rand() - 0.5) * 0.35;
        const fuelRes = accel * 4.8 + (rand() - 0.5) * 0.6;
        const anomalyDensity = Math.min(1, Math.max(0, accel * 0.85 + (rand() - 0.5) * 0.1));
        const twinDeg = Math.min(1, Math.max(0, accel * 0.72 + (rand() - 0.5) * 0.06));

        rows.push([opHours, cht, egt, oilPressDrop, vib, fuelRes, anomalyDensity, twinDeg]);
        targets.push(remaining);
      }
    }

    this.trainingCount = rows.length;
    this.featureMeans = new Array(RUL_FEATURES.length).fill(0);
    for (const r of rows) {
      for (let i = 0; i < r.length; i++) this.featureMeans[i] += r[i];
    }
    for (let i = 0; i < this.featureMeans.length; i++) {
      this.featureMeans[i] /= rows.length;
    }

    this.trees = [];
    for (let t = 0; t < this.numTrees; t++) {
      const bootRows: number[][] = [];
      const bootY: number[] = [];
      for (let i = 0; i < rows.length; i++) {
        const pick = Math.floor(rand() * rows.length);
        bootRows.push(rows[pick]);
        bootY.push(targets[pick]);
      }
      this.trees.push(this.buildTree(bootRows, bootY, 0, rand));
    }
  }

  public predict(
    telemetry: TelemetryRecord,
    twin: DigitalTwinState,
    engine: EngineProfile,
    recentAnomalyRate: number
  ): RulPrediction {
    const s = telemetry.sensors;
    const oilMarginDrop = Math.max(0, twin.expected.oilPressure - s.oilPressure);
    const x = [
      s.operatingHours,
      Number.isFinite(s.cht) ? s.cht : twin.expected.cht,
      Number.isFinite(s.egt) ? s.egt : twin.expected.egt,
      Number.isFinite(oilMarginDrop) ? oilMarginDrop : 0,
      Number.isFinite(s.vibration) ? s.vibration : twin.expected.vibration,
      Math.max(0, twin.residuals.fuelFlow),
      Math.min(1, Math.max(0, recentAnomalyRate)),
      twin.degradationIndex,
    ];

    const preds = this.trees.map((t) => this.predictTree(t, x));
    const meanRul = preds.reduce((a, b) => a + b, 0) / preds.length;
    const stdRul = Math.sqrt(variance(preds));
    const estimatedRulHours = Math.max(4, Math.round(meanRul * 10) / 10);
    const uncertaintyHours = Math.max(4.5, Math.round(stdRul * 10) / 10);

    // Estimate degradation trend qualitatively from health score & degradation index
    let degradationTrend: RulPrediction['degradationTrend'] = 'STABLE';
    let degradationRatePerHour = 0.18;
    if (twin.healthScore < 65 || twin.degradationIndex > 0.35) {
      degradationTrend = 'ACCELERATING_DECLINE';
      degradationRatePerHour = 1.45;
    } else if (twin.healthScore < 78 || twin.degradationIndex > 0.22) {
      degradationTrend = 'MODERATE_DECLINE';
      degradationRatePerHour = 0.82;
    } else if (twin.healthScore < 88 || recentAnomalyRate > 0.15) {
      degradationTrend = 'SLOW_DECLINE';
      degradationRatePerHour = 0.42;
    }

    // Approximate local feature sensitivity relative to synthetic baseline means
    const featureContributions = RUL_FEATURES.map((feature, idx) => {
      const baseline = this.featureMeans[idx];
      const rel = baseline !== 0 ? (x[idx] - baseline) / Math.abs(baseline) : x[idx];
      const impact = Math.round(Math.max(-100, Math.min(100, rel * 35)));
      return { feature, impact };
    }).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

    return {
      id: `RUL-${telemetry.id}`,
      timestamp: telemetry.timestamp,
      missionId: telemetry.missionId,
      engineId: engine.id,
      estimatedRulHours,
      uncertaintyHours,
      lowerBoundHours: Math.max(2, Math.round((estimatedRulHours - uncertaintyHours) * 10) / 10),
      upperBoundHours: Math.round((estimatedRulHours + uncertaintyHours) * 10) / 10,
      healthScore: twin.healthScore,
      degradationTrend,
      degradationRatePerHour,
      modelStatus: telemetry.validity.isValid ? 'READY' : 'DEGRADED_INPUT',
      modelEngine: 'TypeScript Random Forest Regressor (24 trees)',
      dataOriginLabel: 'SYNTHETIC_TRAINING_AND_PREDICTION',
      featureContributions: featureContributions.slice(0, 6),
    };
  }
}
