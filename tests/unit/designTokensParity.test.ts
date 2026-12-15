import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// web-next/app/globals.css is a hand copy of the SPA's core tokens
// (client/src/index.css). Readers see the SPA and crawlers see web-next, so a
// drifted copy means the two renderings of the same page differ in colour.
// This test fails when a token that exists in both files has different values.

const root = path.resolve(import.meta.dirname, "../..");

function tokenBlock(file: string, selector: string): Map<string, string> {
  const css = readFileSync(path.join(root, file), "utf8");
  const start = css.search(new RegExp(`(^|\\n)\\s*${selector.replace(".", "\\.")}\\s*\\{`));
  if (start < 0) throw new Error(`${selector} not found in ${file}`);
  const open = css.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const body = css.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(m[1], m[2].trim().replace(/\s+/g, " "));
  }
  return tokens;
}

describe("design tokens: web-next mirrors the SPA", () => {
  for (const selector of [":root", ".dark"]) {
    it(`${selector} tokens shared by both files have the same values`, () => {
      const spa = tokenBlock("client/src/index.css", selector);
      const next = tokenBlock("web-next/app/globals.css", selector);
      expect(next.size).toBeGreaterThan(10);
      const drift = [...next]
        .filter(([key, value]) => spa.has(key) && spa.get(key) !== value)
        .map(([key, value]) => `${key}: spa=${spa.get(key)} web-next=${value}`);
      expect(drift).toEqual([]);
    });
  }
});
