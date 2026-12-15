import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import type { GuideEntry } from "./guideEntries";
import { guideDrafts } from "./guideSchema";

// دليل سبق — مكتب فجوات التغطية الخدمية. الجداول إضافية ولا تغيّر جداول التحرير القائمة.
export const deskItems = pgTable("service_desk_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  topic: text("topic").$type<GuideEntry["group"]>().notNull(),
  intent: text("intent").notNull(),
  cycle: text("cycle").notNull(),
  question: text("question").notNull(),
  state: text("state").notNull().default("new"),
  version: integer("version").notNull().default(1),
  ownerId: varchar("owner_id"),
  proposal: text("proposal"),
  reason: text("reason"),
  targetPath: text("target_path"),
  draftId: varchar("draft_id").references(() => guideDrafts.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("service_desk_items_topic_intent_cycle_uidx").on(table.topic, table.intent, table.cycle),
  uniqueIndex("service_desk_items_draft_uidx").on(table.draftId),
  index("service_desk_items_state_updated_idx").on(table.state, table.updatedAt),
]);

export const deskSignals = pgTable("service_desk_signals", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  itemId: varchar("item_id").notNull().references(() => deskItems.id),
  actorId: varchar("actor_id").notNull(),
  postId: text("post_id").notNull(),
  handle: text("handle").notNull(),
  summary: text("summary").notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("service_desk_signals_post_uidx").on(table.postId),
  index("service_desk_signals_item_posted_idx").on(table.itemId, table.postedAt),
]);

export const deskEvents = pgTable("service_desk_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  itemId: varchar("item_id").notNull().references(() => deskItems.id),
  actorId: varchar("actor_id").notNull(),
  action: text("action").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("service_desk_events_item_created_idx").on(table.itemId, table.createdAt)]);

export const deskRuns = pgTable("service_desk_runs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  actorId: varchar("actor_id").notNull(),
  runKey: text("run_key").notNull(),
  handle: text("handle").notNull(),
  status: text("status").notNull(),
  count: integer("count").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("service_desk_runs_actor_key_handle_uidx").on(table.actorId, table.runKey, table.handle),
  index("service_desk_runs_created_idx").on(table.createdAt),
]);

export type DeskItem = typeof deskItems.$inferSelect;
export type DeskSignal = typeof deskSignals.$inferSelect;
export type DeskEvent = typeof deskEvents.$inferSelect;
export type DeskRun = typeof deskRuns.$inferSelect;
