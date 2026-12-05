// Running tally for a scrape, so the log and a status check can show how far
// along it is. Writes a small out/progress.json heartbeat on a timer.

import fs from "node:fs";
import path from "node:path";
import { OUT_DIR } from "./store.js";

export class Progress {
  constructor() {
    this.started = Date.now();
    this.newCount = 0;
    this.skipCount = 0;
    this.perSource = {};
  }

  hit(source) {
    this.newCount++;
    this.perSource[source] = (this.perSource[source] || 0) + 1;
  }

  skip() {
    this.skipCount++;
  }

  sourceTotal() {
    return this.newCount;
  }

  snapshot() {
    const elapsedSec = Math.round((Date.now() - this.started) / 1000);
    return {
      elapsedSec,
      newCount: this.newCount,
      skipCount: this.skipCount,
      ratePerMin: elapsedSec ? Math.round((this.newCount / elapsedSec) * 60) : 0,
      perSource: this.perSource,
      updated: new Date().toISOString(),
    };
  }

  // Start a timer that logs a summary line and writes the heartbeat file.
  startHeartbeat(everyMs = 10000) {
    const file = path.join(OUT_DIR, "progress.json");
    this.timer = setInterval(() => {
      const snap = this.snapshot();
      fs.writeFileSync(file, JSON.stringify(snap, null, 2));
      console.log(`[progress] ${snap.newCount} new, ${snap.skipCount} skipped, ${snap.ratePerMin}/min, ${snap.elapsedSec}s elapsed`);
    }, everyMs);
    this.timer.unref?.();
  }

  stopHeartbeat() {
    if (this.timer) clearInterval(this.timer);
    const file = path.join(OUT_DIR, "progress.json");
    fs.writeFileSync(file, JSON.stringify({ ...this.snapshot(), done: true }, null, 2));
  }
}
