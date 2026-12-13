import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import type { GuideEntry } from "./guideEntries";

const dateTime = (name: string) => timestamp(name, { withTimezone: true });
export type GuideKind = "news" | "answer" | "revision";
export type GuidePayload = { summary: string; steps: string[] };

// Only human administrators manage the source register. Each news event has a separate approval.
export const guideSources = pgTable("service_guide_sources", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  groupKey: text("group_key").$type<GuideEntry["group"]>().notNull(),
  title: text("title").notNull(),
  label: text("label").notNull(),
  url: text("url").notNull(),
  kind: text("kind").$type<"guide" | "news">().notNull(),
  enabled: boolean("enabled").notNull().default(false),
  categoryId: varchar("category_id"),
  eventKey: text("event_key"),
  validFrom: dateTime("valid_from").defaultNow().notNull(),
  expiresAt: dateTime("expires_at"),
}, t => [
  uniqueIndex("service_guide_source_slug").on(t.slug).where(sql`${t.kind} = 'guide'`),
  uniqueIndex("service_guide_event").on(t.eventKey),
]);

export const guideDrafts = pgTable("service_guide_drafts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  actorId: varchar("actor_id").notNull(),
  sourceId: text("source_id").notNull().references(() => guideSources.id),
  sourceHash: text("source_hash").notNull(),
  fingerprint: text("fingerprint").notNull(),
  kind: text("kind").$type<GuideKind>().notNull(),
  baseVersion: integer("base_version").notNull(),
  payload: jsonb("payload").$type<GuidePayload>().notNull(),
  createdAt: dateTime("created_at").defaultNow().notNull(),
}, t => [
  uniqueIndex("service_guide_draft_key").on(t.actorId, t.fingerprint),
  index("service_guide_actor_history").on(t.actorId, t.createdAt),
]);

export const guidePublications = pgTable("service_guide_publications", {
  draftId: varchar("draft_id").primaryKey().references(() => guideDrafts.id),
  slug: text("slug").notNull(),
  version: integer("version"),
  entry: jsonb("entry").$type<GuideEntry>(),
  eventKey: text("event_key"),
  articleId: varchar("article_id"),
  publicPath: text("public_path").notNull(),
  sourceUrl: text("source_url").notNull(),
  digest: text("digest").notNull(),
  checkedAt: dateTime("checked_at").notNull(),
  publishedAt: dateTime("published_at").defaultNow().notNull(),
}, t => [
  uniqueIndex("service_guide_version").on(t.slug, t.version),
  uniqueIndex("service_guide_news_once").on(t.eventKey),
]);

export const guideActions = pgTable("service_guide_actions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  sourceId: text("source_id").references(() => guideSources.id),
  actorId: varchar("actor_id").notNull(),
  action: text("action").$type<import("./guideAdmin").GuideCommand["action"]>().notNull(),
  details: jsonb("details").$type<{
    edition?: unknown; check?: import("./guideAdmin").GuideReview; wordings?: import("./guideAdmin").GuideWording[];
    before?: { label: string; url: string }; url?: string; label?: string;
  }>().notNull().default({}),
  createdAt: dateTime("created_at").default(sql`clock_timestamp()`).notNull(),
}, t => [
  index("service_guide_action_source").on(t.sourceId, t.createdAt),
  index("service_guide_action_time").on(t.createdAt),
]);
