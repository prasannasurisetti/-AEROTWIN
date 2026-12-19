# AeroTwin

**Cloud–Edge Synchronized Digital Twin Platform for Aero Piston Engine Telemetry**  
*Built for SHORE Hackathon 2026 — Problem Statement CH-47*

AeroTwin is a full-stack predictive maintenance prototype that replaces reactive, threshold-only piston engine alarms with continuous synthetic telemetry ingestion, a simplified physics-informed Digital Twin, cloud–edge offline synchronization, statistical ML anomaly detection, Remaining Useful Life (RUL) regression, mission replay, and grounded Gemini AI maintenance advisories.

> **Important Honesty & Safety Notice**  
> AeroTwin operates exclusively on **synthetic simulated telemetry** generated for educational demonstration and hackathon evaluation. It is **not** connected to a physical aircraft engine, does **not** use certified airworthiness limits, and does **not** claim validated real-world mechanical fault diagnosis or fleet RUL intervals.

---

## Architecture Overview

```
Simulated Aero Piston Engine (7 scenarios A–G)
        │
        ▼
Edge Processing Node (/server/edgeProcessor.ts)
  • Sensor validation (missing / frozen / out-of-range filtering)
  • Lightweight local anomaly check & health estimation
  • Local telemetry buffer queue when cloud uplink is offline
  • Duplicate frame protection & timestamp-ordered reconnection sync
        │  (REST + WebSocket /ws)
        ▼
Cloud Backend (/server.ts — Express + WebSocketServer on port 3000)
  ├── Persistent JSON Store (/server/database.ts → ./data/aerotwin-db.json)
  │     Collections: engines, telemetry, missions, digitalTwinStates,
  │     anomalyEvents, rulPredictions, maintenanceAdvisories,
  │     maintenanceRecords, edgeSyncRecords, systemConfig
  ├── Simplified Digital Twin (/server/digitalTwin.ts)
  │     Expected parameters from load, altitude (ISA), ambient temp
  │     Residual = Actual − Expected, normalized σ shifts, composite health score
  ├── ML Anomaly Detection (/server/ml/isolationForest.ts)
  │     64-tree TypeScript Isolation Forest + Physics Residual + Threshold alarms
  ├── RUL Prediction (/server/ml/randomForestRul.ts)
  │     24-tree TypeScript Random Forest Regressor trained on 36 synthetic trajectories
  └── AI Maintenance Advisory (/server/ai/advisoryService.ts)
        Server-side @google/genai (gemini-helium) + deterministic rule-based fallback
```

### Runtime Transparency
- **Database Persistence**: Uses an atomic server-side JSON store (`./data/aerotwin-db.json`) as a reliable zero-configuration fallback when Firebase Firestore credentials are not provisioned.
- **ML Runtime**: Executes genuine **Isolation Forest** and **Random Forest Regressor** ensembles natively in TypeScript inside Node.js (since `scikit-learn` is not pre-installed in the default container). Equivalent Python Scikit-learn parity scripts are included under `/ml_service/`.
- **AI Advisory**: Calls the Gemini API server-side via `@google/genai` (`ai.interactions.create`, model `gemini-helium`, `store: false`) when `GEMINI_API_KEY` is configured; automatically and transparently falls back to deterministic rule-based explanations when unavailable.

---

## Application Pages (11 Modules)
1. **Overview** — 10 live KPIs, cloud sync & maintenance status strips, dynamic waveforms, alerts feed, and `START DEMO`.
2. **Live Telemetry** — Simulator controls (Start/Pause/Resume/Stop/Reset/Speed) and Scenarios A–G with raw frame table.
3. **Digital Twin** — Original interactive animated SVG cutaway of a 4-cylinder boxer engine with Physical vs Virtual toggle, subsystem inspector, health radar, and residual matrix.
4. **Edge & Cloud** — Interactive connectivity-loss toggle, live topology, buffer queue preview, duplicate guard metrics, and sync event log.
5. **AI Fault Detection** — Live Isolation Forest score, feature z-score attribution, and detector comparison (ML vs Physics Residual vs Threshold).
6. **RUL Prediction** — Random Forest RUL curve with ±1σ uncertainty bounds, degradation trend, feature contributions, and transparent synthetic vs validation disclosures.
7. **Mission Simulator** — Create and launch custom environmental missions plus seeded sample mission history.
8. **Mission Replay** — Play/pause, scrub timeline, switch playback speed (0.5x–4x), and inspect synchronized anomalies.
9. **Maintenance** — Decision-support queue (`Pending` / `Under Inspection` / `Completed`), printable report, advisory history, and interactive AI Q&A assistant.
10. **Analytics & Reports** — Historical trends, anomaly distribution, mission comparisons, CSV telemetry export, and printable summary report.
11. **Settings** — Engine thresholds, simulator/edge parameters, honest runtime status, and JSON database export.

---

## Installation & Startup

```bash
npm install
npm run dev      # Starts Express + WebSocket + Vite middleware on http://localhost:3000
npm test         # Runs automated unit & integration tests (tests/core.test.ts)
npm run build    # Production Vite frontend build
npm start        # Starts production server serving /dist + REST/WS APIs
```

### Environment Variables (`.env.example`)
- `GEMINI_API_KEY` *(optional)* — Enables Gemini API natural-language advisories and Q&A. Without it, deterministic rule-based explanations operate automatically.
- `PORT` *(optional, default `3000`)* — Server listening port.

### Hackathon Live Demo Mode (`START DEMO`)
Click **START DEMO** in the sidebar or Overview page to execute a repeatable 9-stage walkthrough:
1. Initialize healthy synthetic engine & baseline mission
2. Synchronize live Digital Twin state over WebSocket
3. Inject gradual multi-parameter degradation drift
4. Observe physics-model residuals diverging prior to static threshold alarms
5. Trigger Isolation Forest ML anomaly detection
6. Compute Random Forest RUL estimate & generate grounded maintenance advisory
7. Simulate cloud connectivity loss (edge continues autonomous buffering)
8. Restore connectivity & synchronize buffered frames in timestamp order
9. Save completed mission ready for Mission Replay scrubbing
