/** Longest frame, in seconds, handed to the session: a background tab must not replay minutes of match. */
const MAX_FRAME_SECONDS = 0.1;

/** Display refreshes shorter than this, in ms, are a fast display: 75 Hz and up. */
const FAST_REFRESH_MS = 13.5;
/** Raw display ticks the automatic cap looks back over. */
const PACING_WINDOW = 120;
/** Share of ticks in that window that may arrive late before the automatic cap steps in. */
const LATE_SHARE = 0.2;
/** A frame may start this many ms early: display ticks jitter, and a cap must not halve itself. */
const CAP_SLACK_MS = 3;

/** Frames per second to draw at most: "auto" (see `GameLoop`), "off", or a number as text. */
export type FramePacing = "auto" | "off" | "60" | "30";

export type FrameScheduler = (callback: (timeMs: number) => void) => void;

/**
 * Turns display frames into `(now, dt)` in seconds. The loop itself is variable-rate; the session
 * accumulates `dt` and steps the authoritative simulation at its fixed 60 Hz.
 *
 * Frames can be capped. The automatic cap watches a fast display (120 or 144 Hz): when the game
 * keeps missing its refreshes, frames alternate between one and two refreshes long, which stutters
 * at any average rate. It then draws at 60 instead, until the next loading screen.
 */
export class GameLoop {
  private previous = 0;
  private pacing: FramePacing = "auto";
  /** Time of the last display tick and of the last frame drawn, in ms. */
  private lastTick = 0;
  private lastDrawn = 0;
  private intervals: number[] = [];
  private holding = false;

  /** Applies the player's frame cap. */
  setPacing(pacing: FramePacing) {
    this.pacing = pacing;
    this.holding = false;
    this.intervals.length = 0;
  }

  /** The cap in force, in frames per second; 0 is none. */
  private get cap() {
    if (this.pacing === "auto") return this.holding ? 60 : 0;
    return this.pacing === "off" ? 0 : Number(this.pacing);
  }

  /** Feeds one display tick to the automatic cap. */
  private watch(timeMs: number) {
    const interval = timeMs - this.lastTick;
    this.lastTick = timeMs;
    if (this.pacing !== "auto" || this.holding || !(interval > 0) || interval > 250) return;
    const intervals = this.intervals;
    intervals.push(interval);
    if (intervals.length < PACING_WINDOW) return;
    // The display's own refresh is the fastest the ticks come at; a tenth of them is evidence enough.
    const sorted = [...intervals].sort((a, b) => a - b);
    const refresh = sorted[Math.floor(PACING_WINDOW / 10)];
    const late = intervals.filter((ms) => ms > refresh * 1.5).length;
    this.holding = refresh < FAST_REFRESH_MS && late > PACING_WINDOW * LATE_SHARE;
    intervals.length = 0;
  }

  constructor(private readonly onFrame: (now: number, dt: number) => void) {}

  start(schedule: FrameScheduler) {
    schedule((timeMs) => {
      this.watch(timeMs);
      const cap = this.cap;
      if (cap && timeMs - this.lastDrawn < 1000 / cap - CAP_SLACK_MS) return;
      this.lastDrawn = timeMs;
      const now = timeMs / 1000;
      const dt = this.previous ? Math.min(MAX_FRAME_SECONDS, now - this.previous) : 0;
      this.previous = now;
      this.onFrame(now, dt);
    });
  }

  /** Forgets the last timestamp so time spent off the loop does not arrive as one large step. */
  resetClock() {
    this.previous = 0;
    // A loading screen is also where the automatic cap gets another try at the full refresh rate.
    this.holding = false;
    this.intervals.length = 0;
  }
}

/** Gate for work that should run at most once per `interval` seconds of frame time. */
export class Throttle {
  private next = 0;

  constructor(private readonly interval: number) {}

  ready(now: number): boolean {
    if (now < this.next) return false;
    this.next = now + this.interval;
    return true;
  }
}
