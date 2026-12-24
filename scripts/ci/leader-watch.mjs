#!/usr/bin/env node
/**
 * يتأكد من خارج الخادم أن نسخة واحدة على الأقل تمسك القيادة. بلا قائد تتوقف كل
 * المهام المجدولة (ومنها نشر الأخبار المجدولة) مع أن الموقع يعمل.
 * قراءة فقط من /health؛ كل رد يأتي من نسخة واحدة، فيكفي قائد واحد بين عدة ردود.
 *
 * الخروج: 0 قائد موجود · 2 لا قائد طوال النافذة · 3 تعذرت القراءة.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** أقل عدد ردود سليمة قبل الحكم بأن القيادة غائبة. */
export const MIN_VALID_SAMPLES = 10;

/** @returns {"leader" | "follower" | "invalid"} */
export function classifySample(status, body) {
  if (status !== 200 || typeof body?.leader !== "boolean") return "invalid";
  return body.leader ? "leader" : "follower";
}

/** @returns {"ok" | "no-leader" | "unreachable"} */
export function decide(samples) {
  if (samples.includes("leader")) return "ok";
  const followers = samples.filter((s) => s === "follower").length;
  return followers >= MIN_VALID_SAMPLES ? "no-leader" : "unreachable";
}

async function sample(url) {
  try {
    const res = await fetch(url, {
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(10_000),
    });
    return classifySample(res.status, await res.json());
  } catch {
    return "invalid";
  }
}

/** يتوقف عند أول قائد؛ وإلا يستمر حتى نهاية النافذة ليتجاوز النشر وإعادة الانتخاب. */
export async function watch({ url, windowMs, intervalMs, read = sample }) {
  const samples = [];
  const deadline = Date.now() + windowMs;
  for (;;) {
    samples.push(await read(url));
    if (samples.at(-1) === "leader" || Date.now() + intervalMs > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return { state: decide(samples), samples };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.HEALTH_URL || "https://api.sabq.org/health";
  const { state, samples } = await watch({
    url,
    windowMs: Number(process.env.WATCH_WINDOW_MS || 300_000),
    intervalMs: Number(process.env.WATCH_INTERVAL_MS || 10_000),
  });
  const count = (kind) => samples.filter((s) => s === kind).length;
  console.log(
    `${state}: ${samples.length} samples (leader ${count("leader")}, follower ${count("follower")}, invalid ${count("invalid")})`,
  );
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `state=${state}\n`);
  process.exitCode = { ok: 0, "no-leader": 2, unreachable: 3 }[state];
}
