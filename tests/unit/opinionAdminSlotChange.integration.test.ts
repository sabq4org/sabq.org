import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as any }));
vi.mock("../../server/db", () => ({ get db() { return state.db; } }));
import { getWriterGapResetAt, upsertWriterSchedule } from "../../server/services/opinionWritersService";

// Reported 2026-12-05: outside a «فرصة» round the editors change a writer's day from
// /dashboard/opinion-writers, but the writer's scheduled article stayed on the old slot
// and his last article on the old slot still blocked the new day for 6.5 days.
const url = process.env.OPINION_SLOT_TEST_DATABASE_URL;
const local = url && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
const suite = local ? describe : describe.skip;
// Session-scoped TEMP tables on one connection; upsertWriterSchedule opens its own
// transaction, so each test deletes its temp rows instead of rolling back.
let client: pg.Client;

// Friday 2026-10-16, 11:00 Riyadh. Weekly slot Friday 14:30 Riyadh (11:30Z).
const NOW = new Date("2026-10-16T08:00:00Z");
const NEXT_FRIDAY = "2026-10-23 11:30:00";
// Sunday 10:00 Riyadh = 07:00Z; the first Sunday after NOW is 18 Oct.
const FIRST_SUNDAY = "2026-10-18T07:00:00.000Z";

suite("admin weekly-slot change — actual PostgreSQL, temp tables", () => {
  beforeAll(async () => {
    client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2000 });
    await client.connect();
    await client.query(`CREATE TEMP TABLE opinion_writer_schedules (
      id text PRIMARY KEY DEFAULT gen_random_uuid()::text, writer_id text NOT NULL UNIQUE, weekday int NOT NULL,
      publish_time varchar(5) NOT NULL DEFAULT '06:00', active boolean NOT NULL DEFAULT true, notes text,
      updated_by text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
    )`);
    await client.query(`CREATE TEMP TABLE opinion_slot_changes (
      id text PRIMARY KEY, round_id text NOT NULL, writer_id text NOT NULL, from_weekday int NOT NULL,
      from_time varchar(5) NOT NULL, to_weekday int NOT NULL, to_time varchar(5) NOT NULL,
      terms_accepted_at timestamp NOT NULL, created_at timestamp NOT NULL DEFAULT now()
    )`);
    await client.query(`CREATE TEMP TABLE articles (
      id text PRIMARY KEY, article_type text, author_id text, status text, review_status text,
      published_at timestamp, scheduled_at timestamp, updated_at timestamp
    )`);
    state.db = drizzle(client);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await client?.end();
  });
  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    await client.query(`INSERT INTO opinion_writer_schedules(writer_id, weekday, publish_time, notes, created_at, updated_at)
      VALUES ('writer',5,'14:30','old note','2026-01-01','2026-01-01')`);
    await client.query(`INSERT INTO articles VALUES
      ('pub','opinion','writer','published',NULL,'2026-10-09 11:30',NULL,'2026-10-09 11:30'),
      ('next','opinion','writer','scheduled',NULL,NULL,'${NEXT_FRIDAY}','2026-10-15 10:00')`);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await client.query("DELETE FROM opinion_writer_schedules");
    await client.query("DELETE FROM articles");
  });

  const scheduledAt = async (id: string) =>
    (await client.query("SELECT scheduled_at FROM articles WHERE id = $1", [id])).rows[0].scheduled_at as Date;

  it("moving the writer to a new day moves his scheduled article and resets the weekly gap", async () => {
    const result = await upsertWriterSchedule("writer", { weekday: 0, publishTime: "10:00" }, "editor");

    expect(result).toMatchObject({ weekday: 0, publishTime: "10:00", active: true });
    expect(result.moved).toHaveLength(1);
    expect(result.moved[0]).toMatchObject({ id: "next", toAt: FIRST_SUNDAY });
    expect((await scheduledAt("next")).toISOString()).toBe(FIRST_SUNDAY);
    // The article published a week ago on the old slot no longer counts toward the gap.
    expect((await getWriterGapResetAt(["writer"])).get("writer")?.toISOString()).toBe(NOW.toISOString());
  });

  it("a notes-only edit keeps the slot, the articles and the gap as they were", async () => {
    const result = await upsertWriterSchedule("writer", { weekday: 5, notes: "new note" }, "editor");

    expect(result).toMatchObject({ weekday: 5, publishTime: "14:30", notes: "new note" });
    expect(result.moved).toEqual([]);
    expect((await scheduledAt("next")).toISOString()).toBe("2026-10-23T11:30:00.000Z");
    expect((await getWriterGapResetAt(["writer"])).get("writer")?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("deactivating the writer does not move his scheduled article", async () => {
    const result = await upsertWriterSchedule("writer", { weekday: 0, publishTime: "10:00", active: false }, "editor");

    expect(result.active).toBe(false);
    expect(result.moved).toEqual([]);
    expect((await scheduledAt("next")).toISOString()).toBe("2026-10-23T11:30:00.000Z");
  });
});
