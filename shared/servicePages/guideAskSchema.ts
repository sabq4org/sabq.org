import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

// «اسأل مُعين»: أسئلة زوار دليل الخدمات مجمّعة بنص السؤال المطبّع. بلا أي بيانات للزائر.
export const guideVisitorQuestions = pgTable("service_guide_questions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()::text`),
  questionKey: text("question_key").notNull(),
  sample: text("sample").notNull(),
  askedCount: integer("asked_count").notNull().default(1),
  answered: boolean("answered").notNull().default(false),
  helpfulYes: integer("helpful_yes").notNull().default(0),
  helpfulNo: integer("helpful_no").notNull().default(0),
  sourceHref: text("source_href"),
  topic: text("topic"),
  firstAskedAt: timestamp("first_asked_at", { withTimezone: true }).notNull().defaultNow(),
  lastAskedAt: timestamp("last_asked_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  deskItemId: varchar("desk_item_id"),
}, (table) => [
  uniqueIndex("service_guide_questions_key_uidx").on(table.questionKey),
  index("service_guide_questions_open_idx").on(table.answered, table.lastAskedAt),
]);
