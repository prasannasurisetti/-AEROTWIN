import {
  DigitalTwinState,
  EngineProfile,
  EngineStatus,
  ExpectedParameters,
  ResidualMap,
  SensorValues,
  TelemetryRecord,
} from '../shared/types.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

/**
 * Simplified educational physics-informed reference model for a 4-cylinder boxer aero piston engine.
 * NOT a validated thermodynamic CFD or certified engine performance deck.
 */
export function computeExpectedParameters(
  loadPct: number,
  altitudeM: number,
  ambientTempC: number,
  observedRpm?: number
): ExpectedParameters {
  const load = clamp(loadPct / 100, 0.15, 1.05);
  // International Standard Atmosphere (ISA) approximate density ratio
  const tempK = Math.max(216.65, 288.15 + (ambientTempC - 15) - 0.0065 * altitudeM);
  const pressureRatio = Math.pow(1 - (0.0065 * clamp(altitudeM, 0, 8000)) / 288.15, 5.255);
  const densityRatio = clamp((pressureRatio * 288.15) / tempK, 0.45, 1.15);

  const expectedRpm = 2000 + load * 3400; // ~2000 idle, ~5400 high load
  const rpmForThermal = Number.isFinite(observedRpm) && (observedRpm ?? 0) > 800 ? (observedRpm as number) : expectedRpm;
  const rpmRatio = clamp((rpmForThermal - 1800) / 3800, 0.1, 1.1);

  // Cooling effectiveness decreases slightly with altitude (lower air density)
  const coolingPenalty = (1 - densityRatio) * 18;
  const expectedCht = 118 + rpmRatio * 48 + load * 22 + (ambientTempC - 15) * 0.65 + coolingPenalty;
  const expectedEgt = 560 + rpmRatio * 145 + load * 78 + (ambientTempC - 15) * 0.4 + (1 - densityRatio) * 16;

  // Oil temperature tracks CHT and ambient with slight thermal inertia offset
  const expectedOilTemp = 66 + rpmRatio * 26 + load * 12 + (ambientTempC - 15) * 0.52 + coolingPenalty * 0.4;

  // Oil pressure rises with RPM and decreases as oil temperature increases (viscosity drop)
  const viscosityFactor = (expectedOilTemp - 85) * 0.015;
  const expectedOilPressure = clamp(2.85 + rpmRatio * 1.95 - viscosityFactor, 2.2, 5.2);

  // Fuel flow scales with power demand and air density
  const expectedFuelFlow = Math.max(4.5, (5.5 + load * 19.5 + rpmRatio * 5.2) * (0.65 + 0.35 * densityRatio));

  // Nominal baseline RMS vibration grows mildly with RPM
  const expectedVibration = 1.05 + rpmRatio * 1.35 + load * 0.35;

  // Alternator nominal bus voltage
  const expectedAlternatorVoltage = 14.1;

  return {
    rpm: round(expectedRpm, 0),
    cht: round(expectedCht, 1),
    egt: round(expectedEgt, 1),
    oilPressure: round(expectedOilPressure, 2),
    oilTemp: round(expectedOilTemp, 1),
    fuelFlow: round(expectedFuelFlow, 2),
    vibration: round(expectedVibration, 2),
    alternatorVoltage: round(expectedAlternatorVoltage, 2),
  };
}

export function computeResiduals(actual: SensorValues, expected: ExpectedParameters): ResidualMap {
  const safeVal = (v: number, exp: number) => (Number.isFinite(v) ? round(v - exp, 2) : 0);
  return {
    rpm: safeVal(actual.rpm, expected.rpm),
    cht: safeVal(actual.cht, expected.cht),
    egt: safeVal(actual.egt, expected.egt),
    oilPressure: safeVal(actual.oilPressure, expected.oilPressure),
    oilTemp: safeVal(actual.oilTemp, expected.oilTemp),
    fuelFlow: safeVal(actual.fuelFlow, expected.fuelFlow),
    vibration: safeVal(actual.vibration, expected.vibration),
    alternatorVoltage: safeVal(actual.alternatorVoltage, expected.alternatorVoltage),
  };
}

export function computeNormalizedResiduals(residuals: ResidualMap): ResidualMap {
  return {
    rpm: round(residuals.rpm / 220, 2),
    cht: round(residuals.cht / 14, 2),
    egt: round(residuals.egt / 32, 2),
    oilPressure: round(residuals.oilPressure / 0.45, 2),
    oilTemp: round(residuals.oilTemp / 9, 2),
    fuelFlow: round(residuals.fuelFlow / 2.2, 2),
    vibration: round(residuals.vibration / 0.9, 2),
    alternatorVoltage: round(residuals.alternatorVoltage / 0.6, 2),
  };
}

export class DigitalTwinEngine {
  private lastState: DigitalTwinState | null = null;
  private emaHealth = 96.5;

  public synchronize(telemetry: TelemetryRecord, engine: EngineProfile, syncLatencyMs = 12): DigitalTwinState {
    const start = Date.now();
    const s = telemetry.sensors;
    const expected = computeExpectedParameters(s.engineLoad, s.altitude, s.ambientTemp, s.rpm);
    const residuals = computeResiduals(s, expected);
    const norm = computeNormalizedResiduals(residuals);

    // Subsystem health penalties grounded in residuals & synthetic envelopes
    const chtExcess = Math.max(0, residuals.cht - 6);
    const egtExcess = Math.max(0, residuals.egt - 14);
    const oilTempExcess = Math.max(0, residuals.oilTemp - 4);
    const thermalStress = clamp(
      14 + chtExcess * 1.45 + egtExcess * 0.55 + oilTempExcess * 1.2 + Math.max(0, s.cht - engine.nominalLimits.chtWarn) * 1.5,
      5,
      100
    );

    const oilDrop = Math.max(0, -residuals.oilPressure - 0.15);
    const lubricationMargin = clamp(
      96 - oilDrop * 34 - oilTempExcess * 1.9 - Math.max(0, engine.nominalLimits.oilPressLowWarn - s.oilPressure) * 35,
      5,
      100
    );

    const vibExcess = Math.max(0, residuals.vibration - 0.3);
    const rpmJitter = Math.abs(residuals.rpm) > 180 ? Math.abs(residuals.rpm) - 180 : 0;
    const mechanicalSmoothness = clamp(
      97 - vibExcess * 15 - rpmJitter * 0.045 - Math.max(0, s.vibration - engine.nominalLimits.vibrationWarn) * 12,
      5,
      100
    );

    const fuelPenalty = Math.max(0, Math.abs(residuals.fuelFlow) - 1.5) * 3.0;
    const sensorFaultPenalty = telemetry.validity.isValid ? 0 : 10 + telemetry.validity.missingFields.length * 4;
    const altPenalty = s.alternatorStatus === 'FAULT' ? 14 : s.alternatorStatus === 'DEGRADED' ? 6 : 0;

    // Composite documented health score (weighted subsystems)
    const rawHealth = clamp(
      100 -
        (thermalStress - 14) * 0.36 -
        (96 - lubricationMargin) * 0.34 -
        (97 - mechanicalSmoothness) * 0.32 -
        fuelPenalty -
        sensorFaultPenalty -
        altPenalty,
      8,
      100
    );

    // Smooth slightly with exponential moving average for stable gauge dynamics
    this.emaHealth = this.lastState ? this.emaHealth * 0.65 + rawHealth * 0.35 : rawHealth;
    const healthScore = round(clamp(this.emaHealth, 5, 100), 1);

    let status = EngineStatus.NOMINAL;
    if (
      healthScore < 62 ||
      s.cht >= engine.nominalLimits.chtCrit ||
      s.egt >= engine.nominalLimits.egtCrit ||
      s.oilPressure <= engine.nominalLimits.oilPressLowCrit ||
      s.vibration >= engine.nominalLimits.vibrationCrit
    ) {
      status = EngineStatus.CRITICAL;
    } else if (
      healthScore < 80 ||
      s.cht >= engine.nominalLimits.chtWarn ||
      s.egt >= engine.nominalLimits.egtWarn ||
      s.oilPressure <= engine.nominalLimits.oilPressLowWarn ||
      s.oilTemp >= engine.nominalLimits.oilTempWarn ||
      s.vibration >= engine.nominalLimits.vibrationWarn ||
      !telemetry.validity.isValid
    ) {
      status = EngineStatus.WARNING;
    }

    const twinState: DigitalTwinState = {
      id: `DT-${telemetry.id}`,
      engineId: engine.id,
      missionId: telemetry.missionId,
      timestamp: telemetry.timestamp,
      physical: { ...s },
      expected,
      residuals,
      normalizedResiduals: norm,
      healthScore,
      status,
      degradationIndex: round(clamp((100 - healthScore) / 100, 0, 1), 3),
      thermalStress: round(thermalStress, 1),
      lubricationMargin: round(lubricationMargin, 1),
      mechanicalSmoothness: round(mechanicalSmoothness, 1),
      syncLatencyMs: Math.max(syncLatencyMs, Date.now() - start + 4),
      modelNote:
        'Simplified educational physics-informed Digital Twin (expected state from load, altitude, and ambient temperature). Not a certified thermodynamic simulation.',
      lastTelemetryId: telemetry.id,
    };

    this.lastState = twinState;
    return twinState;
  }

  public getState(): DigitalTwinState | null {
    return this.lastState;
  }

  public reset(): void {
    this.lastState = null;
    this.emaHealth = 96.5;
  }
}
