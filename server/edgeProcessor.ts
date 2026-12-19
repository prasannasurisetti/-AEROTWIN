import {
  EdgeStatusSnapshot,
  EdgeSyncRecord,
  EdgeSyncState,
  EngineProfile,
  SensorValidity,
  TelemetryRecord,
} from '../shared/types.ts';

export class EdgeProcessorNode {
  private nodeId: string;
  private bufferCapacity: number;
  private isOnline = true;
  private syncState: EdgeSyncState = EdgeSyncState.ONLINE;
  private localBuffer: TelemetryRecord[] = [];
  private previousSensors: TelemetryRecord['sensors'] | null = null;
  private seenIds = new Set<string>();
  private totalReceived = 0;
  private totalSynced = 0;
  private totalDuplicatesSkipped = 0;
  private totalFilteredInvalid = 0;
  private lastSyncAt: string | null = null;
  private lastLatencyMs = 14;
  private edgeHealthEstimate = 96;
  private edgeAnomalyCount = 0;
  private frozenStreak = 0;

  constructor(nodeId = 'EDGE-UAV-NODE-01', bufferCapacity = 400) {
    this.nodeId = nodeId;
    this.bufferCapacity = bufferCapacity;
  }

  public configure(nodeId: string, bufferCapacity: number): void {
    this.nodeId = nodeId;
    this.bufferCapacity = bufferCapacity;
  }

  public getIsOnline(): boolean {
    return this.isOnline;
  }

  public setOnline(online: boolean): EdgeSyncRecord {
    this.isOnline = online;
    if (!online) {
      this.syncState = EdgeSyncState.OFFLINE_BUFFERING;
      return {
        id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        timestamp: new Date().toISOString(),
        eventType: 'OFFLINE_DETECTED',
        recordsProcessed: 0,
        duplicatesSkipped: 0,
        bufferSizeAfter: this.localBuffer.length,
        message: 'Cloud uplink lost. Edge node switched to local buffering and autonomous anomaly checks.',
      };
    }
    this.syncState = this.localBuffer.length > 0 ? EdgeSyncState.SYNCING : EdgeSyncState.ONLINE;
    return {
      id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: new Date().toISOString(),
      eventType: 'ONLINE_SYNC',
      recordsProcessed: 0,
      duplicatesSkipped: 0,
      bufferSizeAfter: this.localBuffer.length,
      message: 'Cloud connectivity restored. Ready to synchronize buffered telemetry frames.',
    };
  }

  /**
   * Validates incoming raw sensor data, flags missing/frozen/out-of-range channels,
   * runs lightweight edge health/anomaly checks, and buffers if offline.
   */
  public ingest(
    record: TelemetryRecord,
    engine: EngineProfile
  ): {
    processed: TelemetryRecord;
    duplicateSkipped: boolean;
    buffered: boolean;
    syncLog?: EdgeSyncRecord;
  } {
    // Edge-level duplicate guard
    if (this.seenIds.has(record.id)) {
      this.totalDuplicatesSkipped += 1;
      return {
        processed: record,
        duplicateSkipped: true,
        buffered: false,
        syncLog: {
          id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          timestamp: new Date().toISOString(),
          eventType: 'DUPLICATE_SKIPPED',
          recordsProcessed: 0,
          duplicatesSkipped: 1,
          bufferSizeAfter: this.localBuffer.length,
          message: `Duplicate telemetry frame ${record.id} rejected at edge ingestion.`,
        },
      };
    }
    this.seenIds.add(record.id);
    if (this.seenIds.size > 4000) {
      const first = this.seenIds.values().next().value;
      if (first) this.seenIds.delete(first);
    }

    this.totalReceived += 1;
    const s = record.sensors;
    const missingFields: string[] = [];
    const frozenFields: string[] = [];
    const outOfRangeFields: string[] = [];
    const notes: string[] = [];

    const checkFinite = (key: keyof typeof s, label: string, min: number, max: number) => {
      const val = s[key];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        missingFields.push(label);
        notes.push(`${label} reading missing/NaN`);
      } else if (val < min || val > max) {
        outOfRangeFields.push(label);
        notes.push(`${label} out of physical bounds (${val})`);
      }
    };

    checkFinite('rpm', 'RPM', 0, 8500);
    checkFinite('cht', 'CHT', -20, 320);
    checkFinite('egt', 'EGT', 100, 1080);
    checkFinite('oilPressure', 'Oil Pressure', 0, 12);
    checkFinite('oilTemp', 'Oil Temp', -20, 180);
    checkFinite('fuelFlow', 'Fuel Flow', 0, 75);
    checkFinite('vibration', 'Vibration', 0, 12.5);

    if (
      this.previousSensors &&
      Number.isFinite(s.rpm) &&
      s.rpm === this.previousSensors.rpm &&
      s.cht === this.previousSensors.cht &&
      s.oilPressure === this.previousSensors.oilPressure
    ) {
      this.frozenStreak += 1;
      if (this.frozenStreak >= 1) {
        frozenFields.push('RPM / CHT / Oil Pressure');
        notes.push('Identical multi-channel values indicate possible frozen sensor bus');
      }
    } else {
      this.frozenStreak = 0;
    }

    const validity: SensorValidity = {
      isValid: missingFields.length === 0 && frozenFields.length === 0 && outOfRangeFields.length === 0,
      missingFields,
      frozenFields,
      outOfRangeFields,
      notes,
    };

    if (!validity.isValid) {
      this.totalFilteredInvalid += 1;
    } else {
      this.previousSensors = { ...s };
    }

    // Fast lightweight edge anomaly check
    const lim = engine.nominalLimits;
    const edgeFlag =
      !validity.isValid ||
      (Number.isFinite(s.cht) && s.cht >= lim.chtWarn) ||
      (Number.isFinite(s.egt) && s.egt >= lim.egtWarn) ||
      (Number.isFinite(s.oilPressure) && s.oilPressure <= lim.oilPressLowWarn) ||
      (Number.isFinite(s.vibration) && s.vibration >= lim.vibrationWarn);

    if (edgeFlag) {
      this.edgeAnomalyCount += 1;
    }

    // Lightweight local edge health estimate
    let health = 97;
    if (Number.isFinite(s.cht)) health -= Math.max(0, s.cht - 172) * 0.7;
    if (Number.isFinite(s.oilPressure)) health -= Math.max(0, 3.2 - s.oilPressure) * 14;
    if (Number.isFinite(s.vibration)) health -= Math.max(0, s.vibration - 2.3) * 8;
    if (!validity.isValid) health -= 12;
    this.edgeHealthEstimate = Math.round(Math.max(8, Math.min(100, this.edgeHealthEstimate * 0.6 + health * 0.4)) * 10) / 10;

    const processed: TelemetryRecord = {
      ...record,
      validity,
      edgeAnomalyFlag: edgeFlag,
      edgeHealthScore: this.edgeHealthEstimate,
      edgeProcessingStatus: !this.isOnline
        ? 'BUFFERED'
        : !validity.isValid
          ? 'FILTERED'
          : edgeFlag
            ? 'FLAGGED'
            : 'VALIDATED',
      syncedToCloud: false,
    };

    if (!this.isOnline) {
      this.syncState = EdgeSyncState.OFFLINE_BUFFERING;
      if (this.localBuffer.length >= this.bufferCapacity) {
        this.localBuffer.shift();
      }
      this.localBuffer.push(processed);
      return {
        processed,
        duplicateSkipped: false,
        buffered: true,
        syncLog: {
          id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          timestamp: new Date().toISOString(),
          eventType: 'BUFFERED',
          recordsProcessed: 1,
          duplicatesSkipped: 0,
          bufferSizeAfter: this.localBuffer.length,
          message: `Buffered frame ${processed.id} locally (queue: ${this.localBuffer.length}/${this.bufferCapacity}).`,
        },
      };
    }

    return {
      processed,
      duplicateSkipped: false,
      buffered: false,
      syncLog: !validity.isValid
        ? {
            id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
            timestamp: new Date().toISOString(),
            eventType: 'VALIDATION_FILTER',
            recordsProcessed: 1,
            duplicatesSkipped: 0,
            bufferSizeAfter: this.localBuffer.length,
            message: `Edge flagged invalid sensor data on ${processed.id}: ${validity.notes.join('; ')}.`,
          }
        : undefined,
    };
  }

  /**
   * Drains buffered records sorted by timestamp for cloud synchronization with duplicate accounting.
   */
  public flushBufferToCloud(persistFn: (rec: TelemetryRecord) => boolean): {
    syncedRecords: TelemetryRecord[];
    duplicatesSkipped: number;
    syncLog: EdgeSyncRecord;
  } {
    this.syncState = EdgeSyncState.SYNCING;
    const ordered = [...this.localBuffer].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const syncedRecords: TelemetryRecord[] = [];
    let duplicatesSkipped = 0;

    for (const rec of ordered) {
      rec.syncedToCloud = true;
      const inserted = persistFn(rec);
      if (inserted) {
        syncedRecords.push(rec);
        this.totalSynced += 1;
      } else {
        duplicatesSkipped += 1;
        this.totalDuplicatesSkipped += 1;
      }
    }

    this.localBuffer = [];
    this.lastSyncAt = new Date().toISOString();
    this.lastLatencyMs = 18 + Math.floor(Math.random() * 24);
    this.syncState = this.isOnline ? EdgeSyncState.ONLINE : EdgeSyncState.OFFLINE_BUFFERING;

    const syncLog: EdgeSyncRecord = {
      id: `SYNC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: this.lastSyncAt,
      eventType: 'RECONNECT_SYNC',
      recordsProcessed: syncedRecords.length,
      duplicatesSkipped,
      bufferSizeAfter: 0,
      message: `Synchronized ${syncedRecords.length} buffered record(s) to cloud Digital Twin (${duplicatesSkipped} duplicate(s) skipped).`,
    };

    return { syncedRecords, duplicatesSkipped, syncLog };
  }

  public markDirectSynced(latencyMs = 12): void {
    this.totalSynced += 1;
    this.lastSyncAt = new Date().toISOString();
    this.lastLatencyMs = latencyMs;
  }

  public getStatus(): EdgeStatusSnapshot {
    return {
      nodeId: this.nodeId,
      syncState: this.syncState,
      isOnline: this.isOnline,
      bufferSize: this.localBuffer.length,
      bufferCapacity: this.bufferCapacity,
      totalReceived: this.totalReceived,
      totalSynced: this.totalSynced,
      totalDuplicatesSkipped: this.totalDuplicatesSkipped,
      totalFilteredInvalid: this.totalFilteredInvalid,
      lastSyncAt: this.lastSyncAt,
      lastLatencyMs: this.lastLatencyMs,
      edgeHealthEstimate: this.edgeHealthEstimate,
      edgeAnomalyCount: this.edgeAnomalyCount,
      recentBufferPreview: this.localBuffer.slice(-8).map((r) => ({
        id: r.id,
        timestamp: r.timestamp,
        rpm: Number.isFinite(r.sensors.rpm) ? r.sensors.rpm : 0,
        cht: Number.isFinite(r.sensors.cht) ? r.sensors.cht : 0,
        oilPressure: Number.isFinite(r.sensors.oilPressure) ? r.sensors.oilPressure : 0,
        vibration: Number.isFinite(r.sensors.vibration) ? r.sensors.vibration : 0,
      })),
    };
  }

  public getBufferedRecords(): TelemetryRecord[] {
    return [...this.localBuffer];
  }

  public reset(): void {
    this.localBuffer = [];
    this.previousSensors = null;
    this.seenIds.clear();
    this.totalReceived = 0;
    this.totalSynced = 0;
    this.totalDuplicatesSkipped = 0;
    this.totalFilteredInvalid = 0;
    this.edgeAnomalyCount = 0;
    this.edgeHealthEstimate = 96;
    this.isOnline = true;
    this.syncState = EdgeSyncState.ONLINE;
    this.frozenStreak = 0;
  }
}
