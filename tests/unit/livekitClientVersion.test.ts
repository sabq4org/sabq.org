import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const MINIMUM_SAFE_VERSION = [2, 22, 4] as const;

function numericVersion(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new Error(`Invalid livekit-client version: ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isAtLeast(actual: readonly number[], minimum: readonly number[]): boolean {
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] !== minimum[index]) return actual[index] > minimum[index];
  }
  return true;
}

describe("livekit-client negotiation error handling", () => {
  it("keeps the installed SDK at the first release that catches renegotiation failures", () => {
    const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
    const requested = manifest.dependencies["livekit-client"] as string;
    const installed = lock.packages["node_modules/livekit-client"].version as string;

    expect(requested).toBe("^2.22.4");
    expect(isAtLeast(numericVersion(installed), MINIMUM_SAFE_VERSION)).toBe(true);
  });
});
