/**
 * The composition root: the one place concrete classes are chosen and wired
 * together. Everything else depends on interfaces handed to it from here.
 */
import type pg from "pg";

import type { Config } from "./config/env.js";
import { createPool } from "./db/pool.js";
import { SystemClock, type Clock } from "./domain/clock.js";

export interface Container {
  config: Config;
  pool: pg.Pool;
  clock: Clock;
  close(): Promise<void>;
}

/** Replacements for tests: a fixed clock, a scripted payment gateway... */
export interface Overrides {
  clock?: Clock;
}

export function buildContainer(config: Config, overrides: Overrides = {}): Container {
  const pool = createPool(config.databaseUrl);
  const clock = overrides.clock ?? new SystemClock();
  return {
    config,
    pool,
    clock,
    close: () => pool.end(),
  };
}
