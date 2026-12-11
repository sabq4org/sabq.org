import { describe, expect, it } from "vitest";
import {
  getLeaderLockPoolConfig,
  getSessionFallbackPoolConfig,
  SESSION_FALLBACK_POOL_DEFAULT_MAX,
  shouldRunStartupMaintenance,
  toDirectNeonUrl,
} from "../../server/dbPoolConfig";

describe("session fallback pool config", () => {
  it("uses a small pool with bounded timeouts by default", () => {
    const config = getSessionFallbackPoolConfig("postgresql://example/db", {});

    expect(config.max).toBe(SESSION_FALLBACK_POOL_DEFAULT_MAX);
    expect(config.min).toBe(0);
    expect(config.connectionTimeoutMillis).toBe(2_000);
    expect(config.query_timeout).toBe(2_500);
  });

  it("clamps the configurable pool size between 1 and 10", () => {
    expect(getSessionFallbackPoolConfig("postgresql://example/db", {
      SESSION_FALLBACK_POOL_MAX: "0",
    }).max).toBe(1);
    expect(getSessionFallbackPoolConfig("postgresql://example/db", {
      SESSION_FALLBACK_POOL_MAX: "99",
    }).max).toBe(10);
    expect(getSessionFallbackPoolConfig("postgresql://example/db", {
      SESSION_FALLBACK_POOL_MAX: "invalid",
    }).max).toBe(SESSION_FALLBACK_POOL_DEFAULT_MAX);
  });
});

describe("startup database maintenance gate", () => {
  it("is disabled unless explicitly enabled", () => {
    expect(shouldRunStartupMaintenance({})).toBe(false);
    expect(shouldRunStartupMaintenance({ RUN_DB_STARTUP_MAINTENANCE: "false" })).toBe(false);
    expect(shouldRunStartupMaintenance({ RUN_DB_STARTUP_MAINTENANCE: "true" })).toBe(true);
  });

  it("keeps the legacy skip flag as a higher-priority safety override", () => {
    expect(shouldRunStartupMaintenance({
      RUN_DB_STARTUP_MAINTENANCE: "true",
      SKIP_DB_MAINTENANCE: "true",
    })).toBe(false);
  });
});

describe("leader lock pool uses a direct (non-pooler) Neon connection", () => {
  it("strips -pooler from the Neon host and keeps everything else", () => {
    expect(toDirectNeonUrl("postgresql://u:p@ep-shy-block-abc-pooler.c-2.us-east-1.aws.neon.tech/neondb?sslmode=require"))
      .toBe("postgresql://u:p@ep-shy-block-abc.c-2.us-east-1.aws.neon.tech/neondb?sslmode=require");
  });
  it("leaves direct and non-Neon URLs unchanged", () => {
    const direct = "postgresql://u:p@ep-x.us-east-1.aws.neon.tech/db";
    expect(toDirectNeonUrl(direct)).toBe(direct);
    expect(toDirectNeonUrl("postgres://u:p@localhost:5432/db")).toBe("postgres://u:p@localhost:5432/db");
  });
  it("lets LEADER_LOCK_DATABASE_URL override the derived URL", () => {
    const cfg = getLeaderLockPoolConfig("postgresql://u:p@ep-a-pooler.x.neon.tech/db", { LEADER_LOCK_DATABASE_URL: "postgres://o" });
    expect(cfg.connectionString).toBe("postgres://o");
    expect(cfg.max).toBe(2);
  });
});
