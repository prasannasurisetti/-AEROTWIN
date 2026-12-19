import { GoogleGenAI } from '@google/genai';
import {
  AnomalyEvent,
  AnomalySeverity,
  DigitalTwinState,
  MaintenanceAdvisory,
  MissionSummary,
  RulPrediction,
} from '../../shared/types.ts';

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getClient(): GoogleGenAI | null {
  if (!hasGeminiKey()) return null;
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AdvisoryContextInput {
  twin: DigitalTwinState | null;
  rul: RulPrediction | null;
  anomalies: AnomalyEvent[];
  lastMission: MissionSummary | null;
}

function inferSubsystem(sensorName: string): string {
  const lower = sensorName.toLowerCase();
  if (lower.includes('cht') || lower.includes('egt') || lower.includes('temp')) return 'Cylinder & Cooling / Exhaust';
  if (lower.includes('oil')) return 'Lubrication System';
  if (lower.includes('vib') || lower.includes('rpm')) return 'Rotating Assembly & Mounts';
  if (lower.includes('fuel')) return 'Fuel Metering & Mixture';
  if (lower.includes('alt')) return 'Electrical Charging Bus';
  return 'General Powerplant Telemetry';
}

function deterministicInspectionText(subsystem: string): string {
  switch (subsystem) {
    case 'Cylinder & Cooling / Exhaust':
      return 'Decision-support check: Inspect cooling baffle seals, cylinder fin cleanliness, exhaust manifold clamps, and CHT/EGT thermocouple seating during scheduled inspection.';
    case 'Lubrication System':
      return 'Decision-support check: Verify oil level, oil filter differential/debris screen, oil cooler airflow, and pressure transducer continuity.';
    case 'Rotating Assembly & Mounts':
      return 'Decision-support check: Inspect propeller balance, engine mount isolators, harmonic damping hardware, and accelerometer mounting torque.';
    case 'Fuel Metering & Mixture':
      return 'Decision-support check: Review injector/carburetor mixture trim, fuel filter restriction, and fuel-flow sender calibration.';
    default:
      return 'Decision-support check: Perform routine visual inspection of harnesses, sensor connectors, and operating log trends before next scheduled interval.';
  }
}

export function buildDeterministicAdvisory(
  ctx: AdvisoryContextInput,
  triggerAnomaly?: AnomalyEvent
): MaintenanceAdvisory {
  const now = new Date().toISOString();
  const topAnomaly = triggerAnomaly ?? ctx.anomalies[0];
  const twin = ctx.twin;
  const rul = ctx.rul;

  const affectedSensor = topAnomaly?.affectedSensor ?? (twin && twin.residuals.cht > 12 ? 'CHT' : 'Engine Envelope');
  const subsystem = inferSubsystem(affectedSensor);
  const severity = topAnomaly?.severity ?? (twin && twin.healthScore < 65 ? AnomalySeverity.HIGH : twin && twin.healthScore < 82 ? AnomalySeverity.MEDIUM : AnomalySeverity.LOW);

  const evidence: string[] = [];
  if (twin) {
    evidence.push(`Digital Twin health score: ${twin.healthScore.toFixed(1)}/100 (${twin.status}).`);
    evidence.push(
      `Residuals (Actual − Expected): CHT ${twin.residuals.cht >= 0 ? '+' : ''}${twin.residuals.cht}°C, EGT ${twin.residuals.egt >= 0 ? '+' : ''}${twin.residuals.egt}°C, Oil Press ${twin.residuals.oilPressure >= 0 ? '+' : ''}${twin.residuals.oilPressure} bar, Vibration ${twin.residuals.vibration >= 0 ? '+' : ''}${twin.residuals.vibration} mm/s.`
    );
  }
  if (topAnomaly) {
    evidence.push(`Triggering detector (${topAnomaly.method}): ${topAnomaly.summary}`);
  }
  if (rul) {
    evidence.push(
      `Synthetic Random Forest RUL estimate: ${rul.estimatedRulHours} h ± ${rul.uncertaintyHours} h (trend: ${rul.degradationTrend.replaceAll('_', ' ')}).`
    );
  }

  const title = topAnomaly
    ? `${affectedSensor} Deviation — ${subsystem} Advisory`
    : twin && twin.healthScore < 82
      ? `Trending Health Decline (${twin.healthScore.toFixed(0)}/100)`
      : 'Nominal Engine Envelope Summary';

  const explanation = topAnomaly
    ? `Rule-based analysis detected abnormal behavior on ${affectedSensor} via ${topAnomaly.method}. Actual readings departed from the simplified physics-informed Digital Twin expectation, indicating elevated stress in the ${subsystem} subsystem. Because this platform uses synthetic telemetry and statistical anomaly detection, this advisory highlights where to focus inspection rather than diagnosing a specific certified mechanical failure.`
    : `Engine telemetry currently remains within or close to the simplified synthetic operating envelope. Health score is ${twin?.healthScore.toFixed(1) ?? 'N/A'}/100 with ${rul ? `estimated synthetic RUL of ${rul.estimatedRulHours} h (±${rul.uncertaintyHours} h)` : 'pending RUL estimation'}.`;

  return {
    id: `ADV-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    timestamp: now,
    missionId: twin?.missionId ?? ctx.lastMission?.id ?? 'MSN-LIVE-001',
    engineId: twin?.engineId ?? 'ENG-AT4-001',
    title,
    severity,
    affectedSubsystem: subsystem,
    supportingEvidence: evidence,
    recommendedInspection: deterministicInspectionText(subsystem),
    uncertaintyNote: rul
      ? `Estimated uncertainty ±${rul.uncertaintyHours} h from synthetic Random Forest tree ensemble variance. Advisory is decision-support only — not certified airworthiness guidance.`
      : 'Advisory generated by deterministic rule-based fallback using simplified synthetic telemetry.',
    explanation,
    source: 'DETERMINISTIC_FALLBACK',
    relatedAnomalyId: topAnomaly?.id,
  };
}

export async function generateMaintenanceAdvisory(
  ctx: AdvisoryContextInput,
  triggerAnomaly?: AnomalyEvent
): Promise<MaintenanceAdvisory> {
  const fallback = buildDeterministicAdvisory(ctx, triggerAnomaly);
  const ai = getClient();
  if (!ai) {
    return fallback;
  }

  const promptPayload = {
    engineStatus: ctx.twin?.status,
    healthScore: ctx.twin?.healthScore,
    physicalSensors: ctx.twin?.physical,
    expectedSensors: ctx.twin?.expected,
    residuals: ctx.twin?.residuals,
    thermalStress: ctx.twin?.thermalStress,
    lubricationMargin: ctx.twin?.lubricationMargin,
    mechanicalSmoothness: ctx.twin?.mechanicalSmoothness,
    rulPrediction: ctx.rul
      ? {
          estimatedRulHours: ctx.rul.estimatedRulHours,
          uncertaintyHours: ctx.rul.uncertaintyHours,
          trend: ctx.rul.degradationTrend,
          modelEngine: ctx.rul.modelEngine,
        }
      : null,
    recentAnomalies: ctx.anomalies.slice(0, 4).map((a) => ({
      method: a.method,
      severity: a.severity,
      score: a.score,
      sensor: a.affectedSensor,
      summary: a.summary,
    })),
    triggerAnomaly: triggerAnomaly
      ? {
          method: triggerAnomaly.method,
          sensor: triggerAnomaly.affectedSensor,
          summary: triggerAnomaly.summary,
        }
      : null,
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are AeroTwin, an aerospace propulsion predictive maintenance decision-support assistant. Use ONLY the provided structured telemetry, Digital Twin residuals, ML anomaly scores, and RUL outputs. NEVER invent sensor numbers, NEVER claim certified airworthiness instructions, and NEVER claim to confirm a specific mechanical fault from statistical anomaly detection alone. Be concise, technical, and precise.',
      input: `Generate a structured maintenance advisory JSON grounded strictly in this telemetry context:\n${JSON.stringify(promptPayload)}`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            explanation: { type: 'string' },
            affectedSubsystem: { type: 'string' },
            recommendedInspection: { type: 'string' },
            uncertaintyNote: { type: 'string' },
          },
          required: ['title', 'explanation', 'affectedSubsystem', 'recommendedInspection', 'uncertaintyNote'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as {
      title: string;
      explanation: string;
      affectedSubsystem: string;
      recommendedInspection: string;
      uncertaintyNote: string;
    };

    return {
      ...fallback,
      title: parsed.title || fallback.title,
      explanation: parsed.explanation || fallback.explanation,
      affectedSubsystem: parsed.affectedSubsystem || fallback.affectedSubsystem,
      recommendedInspection: parsed.recommendedInspection || fallback.recommendedInspection,
      uncertaintyNote: parsed.uncertaintyNote || fallback.uncertaintyNote,
      source: 'GEMINI_AI',
    };
  } catch (err) {
    console.warn('[AdvisoryService] Gemini API unavailable, falling back to deterministic advisory:', err instanceof Error ? err.message : err);
    return fallback;
  }
}

export async function answerAssistantQuestion(
  question: string,
  ctx: AdvisoryContextInput
): Promise<{ answer: string; source: 'GEMINI_AI' | 'DETERMINISTIC_FALLBACK' }> {
  const q = question.toLowerCase();
  const twin = ctx.twin;
  const rul = ctx.rul;

  const buildDeterministicAnswer = (): string => {
    if (q.includes('rul') || q.includes('remaining') || q.includes('life')) {
      if (!rul) return 'No RUL prediction has been computed yet. Start the simulator to generate synthetic telemetry and Random Forest predictions.';
      return `The TypeScript Random Forest Regressor estimates a synthetic Remaining Useful Life of ${rul.estimatedRulHours} hours (±${rul.uncertaintyHours} h uncertainty across the 24-tree ensemble). Trend is currently ${rul.degradationTrend.replaceAll('_', ' ')}. Top driving features: ${rul.featureContributions
        .slice(0, 3)
        .map((f) => `${f.feature} (${f.impact >= 0 ? '+' : ''}${f.impact}%)`)
        .join(', ')}. Note: this estimate comes from synthetic degradation sequences, not certified fleet overhaul intervals.`;
    }
    if (q.includes('anomaly') || q.includes('why') || q.includes('detect') || q.includes('fault')) {
      const top = ctx.anomalies[0];
      if (!top) return 'No anomalies are currently logged in this session. Engine behavior remains inside the synthetic normal envelope.';
      return `Most recent anomaly (${top.method}, ${top.severity}): ${top.summary} AeroTwin separates threshold alarms, physics-model residual departures, and Isolation Forest statistical scores so drifting behavior is visible earlier than fixed limit trips.`;
    }
    if (q.includes('degrad') || q.includes('which parameter') || q.includes('residual')) {
      if (!twin) return 'Digital Twin state is not initialized yet.';
      const entries = [
        { name: 'CHT', val: twin.residuals.cht, unit: '°C', norm: Math.abs(twin.normalizedResiduals.cht) },
        { name: 'EGT', val: twin.residuals.egt, unit: '°C', norm: Math.abs(twin.normalizedResiduals.egt) },
        { name: 'Oil Pressure', val: twin.residuals.oilPressure, unit: 'bar', norm: Math.abs(twin.normalizedResiduals.oilPressure) },
        { name: 'Oil Temp', val: twin.residuals.oilTemp, unit: '°C', norm: Math.abs(twin.normalizedResiduals.oilTemp) },
        { name: 'Vibration', val: twin.residuals.vibration, unit: 'mm/s', norm: Math.abs(twin.normalizedResiduals.vibration) },
        { name: 'Fuel Flow', val: twin.residuals.fuelFlow, unit: 'L/h', norm: Math.abs(twin.normalizedResiduals.fuelFlow) },
      ].sort((a, b) => b.norm - a.norm);
      return `Largest current Actual − Expected Digital Twin residuals: ${entries
        .slice(0, 3)
        .map((e) => `${e.name} ${e.val >= 0 ? '+' : ''}${e.val} ${e.unit} (${e.norm.toFixed(2)}σ)`)
        .join('; ')}. Thermal stress is ${twin.thermalStress}/100, lubrication margin ${twin.lubricationMargin}/100, mechanical smoothness ${twin.mechanicalSmoothness}/100.`;
    }
    if (q.includes('mission') || q.includes('summary') || q.includes('last')) {
      const m = ctx.lastMission;
      if (!m) return 'No mission history found yet.';
      return `Mission "${m.name}" (${m.id}) ran scenario ${m.scenario} with ${m.sampleCount} samples, ${m.anomalyCount} anomalies, starting health ${m.initialHealth}/100 and final health ${m.finalHealth}/100. Conditions: ${m.ambientTemp}°C ambient, ${m.altitude} m altitude, ${m.targetLoad}% target load.`;
    }
    if (!twin) return 'Telemetry simulation has not produced a Digital Twin snapshot yet. Start the simulator to evaluate engine condition.';
    return `Current simulated engine condition is ${twin.status} with a composite Digital Twin health score of ${twin.healthScore}/100. RPM is ${twin.physical.rpm}, CHT ${twin.physical.cht}°C (expected ${twin.expected.cht}°C), EGT ${twin.physical.egt}°C, Oil Pressure ${twin.physical.oilPressure} bar, Vibration ${twin.physical.vibration} mm/s. ${
      rul ? `Estimated synthetic RUL: ${rul.estimatedRulHours} h (±${rul.uncertaintyHours} h).` : ''
    } ${ctx.anomalies.length > 0 ? `${ctx.anomalies.length} anomaly event(s) logged.` : 'No anomalies currently recorded.'}`;
  };

  const ai = getClient();
  if (!ai) {
    return { answer: buildDeterministicAnswer(), source: 'DETERMINISTIC_FALLBACK' };
  }

  try {
    const context = {
      twin: ctx.twin
        ? {
            status: ctx.twin.status,
            healthScore: ctx.twin.healthScore,
            physical: ctx.twin.physical,
            expected: ctx.twin.expected,
            residuals: ctx.twin.residuals,
            thermalStress: ctx.twin.thermalStress,
            lubricationMargin: ctx.twin.lubricationMargin,
            mechanicalSmoothness: ctx.twin.mechanicalSmoothness,
          }
        : null,
      rul: ctx.rul,
      recentAnomalies: ctx.anomalies.slice(0, 6).map((a) => ({
        method: a.method,
        severity: a.severity,
        sensor: a.affectedSensor,
        score: a.score,
        summary: a.summary,
      })),
      lastMission: ctx.lastMission,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are AeroTwin propulsion advisor. Answer the user question using ONLY the JSON context supplied. Never fabricate sensor numbers, accuracy percentages, or claim certified airworthiness directives. Clearly mention when data is synthetic. Keep answers crisp and 2-5 sentences.',
      input: `Question: ${question}\n\nStructured telemetry context:\n${JSON.stringify(context)}`,
      store: false,
      generation_config: { thinking_level: 'low' },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return { answer: buildDeterministicAnswer(), source: 'DETERMINISTIC_FALLBACK' };
    }
    return { answer: text, source: 'GEMINI_AI' };
  } catch (err) {
    console.warn('[AdvisoryService] Gemini chat fallback:', err instanceof Error ? err.message : err);
    return { answer: buildDeterministicAnswer(), source: 'DETERMINISTIC_FALLBACK' };
  }
}
