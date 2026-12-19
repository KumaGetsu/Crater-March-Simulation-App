/**
 * Crater March AAA Client Netcode Utilities
 * - ClientInputPredictionBuffer: monotonic sequence tracking, RTT/clock offset estimation,
 *   and smooth visual error damping / reconciliation when authoritative snapshots arrive.
 * - RemoteEntityInterpolationBuffer: 95ms render-delay ring buffer for butter-smooth
 *   20Hz -> 60Hz+ interpolation of all remote dinosaurs with bounded dead-reckoning.
 */

export interface PredictedInputFrame {
  seq: number;
  clientTimeMs: number;
  dtSec: number;
  vx: number;
  vy: number;
  isRunning: boolean;
  heading: number;
}

export interface ReconciledPose {
  x: number;
  y: number;
  heading: number;
  correctionMag: number;
}

function lerpAngleShortest(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ClientInputPredictionBuffer {
  private nextSeq = 1;
  private pending: PredictedInputFrame[] = [];
  private readonly maxPending = 90;
  private smoothOffsetX = 0;
  private smoothOffsetY = 0;
  private rttMs = 60;
  private serverClockOffsetMs = 0;
  private hasClockSync = false;

  allocateSeq(): number {
    return this.nextSeq++;
  }

  getEstimatedServerNowMs(clientNowMs = Date.now()): number {
    return this.hasClockSync ? clientNowMs + this.serverClockOffsetMs : clientNowMs;
  }

  getRttMs(): number {
    return this.rttMs;
  }

  recordPingSample(sentClientMs: number, serverNowMs: number, receivedClientMs = Date.now()): void {
    const sampleRtt = Math.max(8, Math.min(800, receivedClientMs - sentClientMs));
    this.rttMs = this.rttMs * 0.8 + sampleRtt * 0.2;
    const estOffset = serverNowMs - (receivedClientMs - sampleRtt * 0.5);
    if (!this.hasClockSync) {
      this.serverClockOffsetMs = estOffset;
      this.hasClockSync = true;
    } else {
      this.serverClockOffsetMs = this.serverClockOffsetMs * 0.85 + estOffset * 0.15;
    }
  }

  pushInput(frame: Omit<PredictedInputFrame, 'seq'> & { seq?: number }): PredictedInputFrame {
    const seq = frame.seq ?? this.allocateSeq();
    const record: PredictedInputFrame = {
      seq,
      clientTimeMs: frame.clientTimeMs,
      dtSec: frame.dtSec,
      vx: frame.vx,
      vy: frame.vy,
      isRunning: frame.isRunning,
      heading: frame.heading,
    };
    this.pending.push(record);
    if (this.pending.length > this.maxPending) {
      this.pending.splice(0, this.pending.length - this.maxPending);
    }
    return record;
  }

  acknowledgeServerPose(
    lastProcessedSeq: number,
    serverX: number,
    serverY: number,
    predictedX: number,
    predictedY: number,
    tileSpeedPerSec: number
  ): ReconciledPose {
    // Discard inputs already acknowledged by the authoritative server
    if (lastProcessedSeq > 0 && this.pending.length > 0) {
      let cutIdx = 0;
      while (cutIdx < this.pending.length && this.pending[cutIdx].seq <= lastProcessedSeq) {
        cutIdx++;
      }
      if (cutIdx > 0) {
        this.pending.splice(0, cutIdx);
      }
    }

    // Re-apply unacknowledged inputs on top of server authoritative pose
    let replayedX = serverX;
    let replayedY = serverY;
    let lastHeading = 0;
    const speed = Math.max(0.4, tileSpeedPerSec);
    for (let i = 0; i < this.pending.length; i++) {
      const f = this.pending[i];
      const stepScale = speed * Math.min(0.1, Math.max(0.008, f.dtSec)) * (f.isRunning ? 1.35 : 1.0);
      replayedX += f.vx * stepScale;
      replayedY += f.vy * stepScale;
      lastHeading = f.heading;
    }

    const errX = predictedX - replayedX;
    const errY = predictedY - replayedY;
    const errMag = Math.hypot(errX, errY);

    if (errMag > 2.8) {
      // Teleport / large authoritative snap — zero error offset immediately
      this.smoothOffsetX = 0;
      this.smoothOffsetY = 0;
    } else if (errMag > 0.02) {
      // Absorb discrepancy into smooth visual damping offset (no harsh rubber-banding)
      this.smoothOffsetX = errX * 0.72;
      this.smoothOffsetY = errY * 0.72;
    }

    return {
      x: replayedX + this.smoothOffsetX,
      y: replayedY + this.smoothOffsetY,
      heading: lastHeading,
      correctionMag: errMag,
    };
  }

  decayVisualOffset(dtSec: number): { ox: number; oy: number } {
    const damp = Math.exp(-14 * Math.max(0.001, Math.min(0.1, dtSec)));
    this.smoothOffsetX *= damp;
    this.smoothOffsetY *= damp;
    if (Math.abs(this.smoothOffsetX) < 0.002) this.smoothOffsetX = 0;
    if (Math.abs(this.smoothOffsetY) < 0.002) this.smoothOffsetY = 0;
    return { ox: this.smoothOffsetX, oy: this.smoothOffsetY };
  }

  reset(): void {
    this.pending.length = 0;
    this.smoothOffsetX = 0;
    this.smoothOffsetY = 0;
  }
}

export interface RemotePoseSnapshot {
  timeMs: number;
  x: number;
  y: number;
  heading: number;
  flightAltitude: number;
  vx: number;
  vy: number;
}

export class RemoteEntityInterpolationBuffer {
  private tracks = new Map<string, RemotePoseSnapshot[]>();
  private readonly renderDelayMs: number;
  private readonly maxTrackLen = 14;
  private readonly maxExtrapolateMs = 140;

  constructor(renderDelayMs = 95) {
    this.renderDelayMs = renderDelayMs;
  }

  pushSnapshot(
    entityId: string,
    x: number,
    y: number,
    heading: number,
    flightAltitude = 0,
    vx = 0,
    vy = 0,
    nowMs = performance.now()
  ): void {
    let list = this.tracks.get(entityId);
    if (!list) {
      list = [];
      this.tracks.set(entityId, list);
    }
    const last = list[list.length - 1];
    if (last) {
      // Skip duplicate zero-delta timestamps
      if (nowMs - last.timeMs < 8) {
        last.x = x;
        last.y = y;
        last.heading = heading;
        last.flightAltitude = flightAltitude;
        last.vx = vx;
        last.vy = vy;
        return;
      }
      // Large warp reset (respawn/teleport)
      if (Math.hypot(x - last.x, y - last.y) > 5.0) {
        list.length = 0;
      }
    }
    list.push({ timeMs: nowMs, x, y, heading, flightAltitude, vx, vy });
    if (list.length > this.maxTrackLen) {
      list.splice(0, list.length - this.maxTrackLen);
    }
  }

  sample(
    entityId: string,
    fallbackX: number,
    fallbackY: number,
    fallbackHeading: number,
    fallbackAlt = 0,
    nowMs = performance.now()
  ): { x: number; y: number; heading: number; flightAltitude: number } {
    const list = this.tracks.get(entityId);
    if (!list || list.length === 0) {
      return { x: fallbackX, y: fallbackY, heading: fallbackHeading, flightAltitude: fallbackAlt };
    }
    if (list.length === 1) {
      const s = list[0];
      return { x: s.x, y: s.y, heading: s.heading, flightAltitude: s.flightAltitude };
    }

    const renderTime = nowMs - this.renderDelayMs;
    const newest = list[list.length - 1];

    // Bounded dead-reckoning if packets stall slightly beyond renderDelayMs
    if (renderTime >= newest.timeMs) {
      const prev = list[list.length - 2];
      const dtHist = Math.max(16, newest.timeMs - prev.timeMs);
      const extrapMs = Math.min(this.maxExtrapolateMs, renderTime - newest.timeMs);
      const ratio = extrapMs / dtHist;
      const dx = (newest.x - prev.x) * ratio;
      const dy = (newest.y - prev.y) * ratio;
      // Clamp extrapolation distance to avoid overshoot
      const mag = Math.hypot(dx, dy);
      const maxExtrapDist = 0.65;
      const scale = mag > maxExtrapDist ? maxExtrapDist / mag : 1;
      return {
        x: newest.x + dx * scale,
        y: newest.y + dy * scale,
        heading: newest.heading,
        flightAltitude: newest.flightAltitude,
      };
    }

    if (renderTime <= list[0].timeMs) {
      const s = list[0];
      return { x: s.x, y: s.y, heading: s.heading, flightAltitude: s.flightAltitude };
    }

    // Find bracketing pair
    for (let i = list.length - 2; i >= 0; i--) {
      const a = list[i];
      const b = list[i + 1];
      if (a.timeMs <= renderTime && renderTime <= b.timeMs) {
        const span = Math.max(1, b.timeMs - a.timeMs);
        const t = Math.max(0, Math.min(1, (renderTime - a.timeMs) / span));
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          heading: lerpAngleShortest(a.heading, b.heading, t),
          flightAltitude: a.flightAltitude + (b.flightAltitude - a.flightAltitude) * t,
        };
      }
    }

    return { x: newest.x, y: newest.y, heading: newest.heading, flightAltitude: newest.flightAltitude };
  }

  pruneMissing(activeIds: Set<string>): void {
    for (const id of this.tracks.keys()) {
      if (!activeIds.has(id)) {
        this.tracks.delete(id);
      }
    }
  }

  clear(): void {
    this.tracks.clear();
  }
}
