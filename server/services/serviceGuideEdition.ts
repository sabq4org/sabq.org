import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { guideActions, type GuidePayload } from "@shared/servicePages/guideSchema";
import type { Source } from "./serviceGuideControls";
import { GuideError } from "./serviceGuideError";
import { readDeskPost } from "./serviceGuideXEvidence";

// The registered copy and the fingerprints are supplied by editorial operations,
// never by the scout. Each source is still disabled until checked and approved.
const clean = z.string().max(1200).refine(s => /\p{Script=Arabic}/u.test(s) && !/[<>@\p{Cc}\p{Cf}]|https?:|www\./iu.test(s));
const schema = z.strictObject({
  title: clean, slug: z.string().regex(/^[a-z][a-z0-9-]{2,63}$/),
  summary: clean, steps: z.array(clean).min(1).max(10),
  posts: z.array(z.strictObject({ id: z.string().regex(/^\d{15,20}$/), digest: z.string().regex(/^[0-9a-f]{64}$/) })).min(1).max(4),
});
export type Edition = z.infer<typeof schema>;
const url = (id: string) => "https://x.com/Citizen_care/status/" + id;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
export const editionLinks = (e: Edition) => e.posts.map(p => ({ label: "خدمة المستفيدين في حساب المواطن", href: url(p.id) }));

export async function registeredEdition(source: Source) {
  const { db } = await import("../db");
  const [row] = await db.select().from(guideActions)
    .where(and(eq(guideActions.sourceId, source.id), eq(guideActions.action, "create")))
    .orderBy(desc(guideActions.createdAt)).limit(1);
  return schema.parse(row?.details.edition);
}

export function matchingEdition(source: Pick<Source, "url"|"groupKey"|"kind"|"slug"|"title">, value: unknown): Edition {
  const e = schema.parse(value);
  if (source.kind !== "guide" || source.groupKey !== "citizen" || source.slug !== e.slug ||
    source.title !== e.title || source.url !== url(e.posts[0].id) || new Set(e.posts.map(p=>p.id)).size !== e.posts.length)
    throw new GuideError(409, "approval_changed");
  return e;
}

export async function checkEdition(e: Edition, payload?: GuidePayload) {
  if (payload && (payload.summary !== e.summary || JSON.stringify(payload.steps) !== JSON.stringify(e.steps)))
    throw new GuideError(409, "approval_changed");
  const originals = await Promise.all(e.posts.map(async post => {
    const original = await readDeskPost("Citizen_care", post.id);
    if (original.url !== url(post.id) || sha(original.text) !== post.digest)
      throw new GuideError(422, "evidence_unconfirmed");
    return original.text;
  }));
  return { checkedAt: new Date(), digest: sha(JSON.stringify(e)), originals };
}
