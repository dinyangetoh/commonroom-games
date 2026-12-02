import { randomUUID } from "node:crypto";
import type { AnalyticsEvent, NewAnalyticsEvent } from "./events";
import type { AnalyticsSink } from "./sinks";

/**
 * Collects checkpoints and writes them in small batches, so tracking never slows a game.
 * If the sink fails, events are kept and retried on the next flush (up to a cap).
 */
export class Tracker {
  private queue: AnalyticsEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private flushing: Promise<void> | null = null;

  constructor(
    readonly sink: AnalyticsSink,
    private readonly flushMs = 2000,
    private readonly maxQueue = 5000
  ) {}

  start() {
    this.timer = setInterval(() => void this.flush(), this.flushMs);
    this.timer.unref?.();
  }

  track(event: NewAnalyticsEvent, source: AnalyticsEvent["source"] = "server") {
    this.add({ ...event, id: randomUUID(), at: event.at ?? new Date().toISOString(), source, data: event.data ?? {} });
  }

  /** Already-validated events from a browser (one-device play). */
  add(event: AnalyticsEvent) {
    if (this.queue.length >= this.maxQueue) this.queue.shift();
    this.queue.push(event);
  }

  async flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    if (this.queue.length === 0) return;
    const batch = this.queue.splice(0, 500);
    this.flushing = this.sink
      .write(batch)
      .catch((err) => {
        console.error(`[analytics] ${this.sink.name} write failed; will retry`, err instanceof Error ? err.message : err);
        this.queue.unshift(...batch);
      })
      .finally(() => {
        this.flushing = null;
      });
    return this.flushing;
  }

  async close() {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
    await this.sink.close();
  }
}
