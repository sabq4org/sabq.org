import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { guideActions, type GuidePayload } from "@shared/servicePages/guideSchema";
import type { Source } from "./serviceGuideControls";
import { GuideError } from "./serviceGuideError";
import { readDeskPost } from "./serviceGuideXEvidence";

// The registered copy and the fingerprints are supplied by editorial operations,
// never by the scout. Each source is still disabled until checked and approved.
const clean = z.string().max(1200).refine(s => /\p{Script=Arabic}/u.test(s) && !/[<>@\p{Cc}\p{Cf}]|https?:|www\./iu.test(s));
export const accounts = {
  citizen_care: { name: "Citizen_care", topic: "citizen", label: "خدمة المستفيدين في حساب المواطن" },
  citizenaccount: { name: "citizenaccount", topic: "citizen", label: "حساب المواطن" },
  hrsd_care: { name: "HRSD_Care", topic: "security", label: "العناية بالمستفيدين بوزارة الموارد البشرية" },
} as const;
export const postHandle = z.enum(["citizen_care", "citizenaccount", "hrsd_care"]);
export const editionSchema = z.strictObject({
  title: clean, slug: z.string().regex(/^[a-z][a-z0-9-]{2,63}$/),
  summary: clean, steps: z.array(clean).min(1).max(10),
  itemId: z.string().uuid().optional(), signalCount: z.number().int().positive().optional(),
  posts: z.array(z.strictObject({ handle: postHandle.optional(), id: z.string().regex(/^\d{15,20}$/), digest: z.string().regex(/^[0-9a-f]{64}$/) })).min(1).max(4),
});
export type Edition = z.infer<typeof editionSchema>;
export const accountOf = (post: Edition["posts"][number]) => accounts[post.handle ?? "citizen_care"];
export const postUrl = (post: Edition["posts"][number]) => "https://x.com/" + accountOf(post).name + "/status/" + post.id;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
export const editionLinks = (e: Edition) => e.posts.map(p => ({ label: accountOf(p).label, href: postUrl(p) }));

export async function registeredEdition(source: Source) {
  const { db } = await import("../db");
  const [row] = await db.select().from(guideActions)
    .where(and(eq(guideActions.sourceId, source.id), inArray(guideActions.action, ["create", "edit"])))
    .orderBy(desc(guideActions.createdAt), desc(guideActions.id)).limit(1);
  return editionSchema.parse(row?.details.edition);
}

export function matchingEdition(source: Pick<Source, "url"|"groupKey"|"kind"|"slug"|"title">, value: unknown): Edition {
  const e = editionSchema.parse(value);
  if (source.kind !== "guide" || e.posts.some(p => accountOf(p).topic !== source.groupKey) || source.slug !== e.slug ||
    source.title !== e.title || source.url !== postUrl(e.posts[0]) || new Set(e.posts.map(p=>p.id)).size !== e.posts.length)
    throw new GuideError(409, "approval_changed");
  return e;
}

export async function checkEdition(e: Edition, payload?: GuidePayload) {
  if (payload && (payload.summary !== e.summary || JSON.stringify(payload.steps) !== JSON.stringify(e.steps)))
    throw new GuideError(409, "approval_changed");
  const originals = await Promise.all(e.posts.map(async post => {
    const original = await readDeskPost(accountOf(post).name, post.id);
    if (original.url !== postUrl(post) || sha(original.text) !== post.digest)
      throw new GuideError(422, "evidence_unconfirmed");
    return original.text;
  }));
  return { checkedAt: new Date(), digest: sha(JSON.stringify(e)), originals };
}
