import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../server/db", () => ({ get db() { return holder.db; } }));
import { waitingPage, readQueueCursor, waitingForNotifications } from "../../server/services/staffPublisherQueue";

const url = process.env.EDITORIAL_LIST_TEST_DATABASE_URL;
const local = url && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

// A single, dedicated connection with temporary tables. The caller's tables
// are never read or written, even when the local database has a full schema.
describe.skipIf(!local)("publisher queue across sources", () => {
  let client: pg.Client;
  beforeAll(async () => {
    client = new pg.Client({ connectionString: url });
    await client.connect();
    holder.db = drizzle(client);
    await client.query(`
      SET search_path = pg_temp, pg_catalog;
      SET timezone = 'UTC';
      CREATE TEMP TABLE publishers (id text, agency_name text, logo_url text);
      CREATE TEMP TABLE articles (id text, publisher_id text, status text, publisher_status text,
        title text, publisher_submitted_at timestamp, created_at timestamp);
      CREATE TEMP TABLE social_posts (id text, publisher_id text, article_id text, status text, created_at timestamp);
      CREATE TEMP TABLE publisher_requests (id text, publisher_id text, status text, type text,
        message text, offer jsonb, created_at timestamp);
      CREATE TEMP TABLE publisher_applications (id text, agency_name text, logo_url text,
        contact_person text, status text, created_at timestamp);
      INSERT INTO publishers VALUES ('p','مدار',null);
      INSERT INTO articles SELECT 'r'||i,'p','draft','needs_changes','معاد',null,now()-interval '3 days'
        FROM generate_series(1,105) i;
      INSERT INTO articles SELECT 'a'||i,'p','draft','pending','خبر',now()-interval '2 hours',now()
        FROM generate_series(1,112) i;
      INSERT INTO social_posts VALUES ('t','p','a1','draft',now());
      INSERT INTO publisher_requests VALUES ('sent','p','offered','renewal',null,null,now()),
        ('contact','p','offered','renewal',null,'{"response":"contact"}',now()),
        ('accepted','p','accepted','renewal',null,'{"respondedAt":"2026-02-31T09:00:00Z"}',now());
      INSERT INTO publisher_applications VALUES ('join','لمسة',null,'سارة','pending',now());
    `);
  });
  afterAll(async () => { await client?.end(); });

  it("counts only the staff side and never repeats rows across timestamp ties", async () => {
    const first = await waitingPage(100);
    expect(first.summary).toMatchObject({ waiting: 116, articles: 112, tweets: 1, requests: 2, applications: 1 });
    const cursor = readQueueCursor(first.nextCursor!);
    expect(cursor).not.toBeNull();
    const second = await waitingPage(50, cursor);
    expect(second.items).toHaveLength(16);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map(item => item.id)).size).toBe(116);
    expect(second.items.map(item => item.id)).toContain("renewal_accepted:accepted");
    expect(readQueueCursor("invalid")).toBeNull();
    expect((await waitingPage(50, cursor, true)).items.map(item => item.id)).toEqual(["tweet:t"]);
  });

  it("counts a whole window and returns an empty continuation without losing totals", async () => {
    const now = new Date();
    const events = await waitingForNotifications(new Date(now.getTime() - 86400000), now);
    expect(events).toHaveLength(116);
    const tail = await waitingPage(50, { waitingSince: now.toISOString(), id: "tweet:z" });
    expect(tail.items).toHaveLength(0);
    expect(tail.total).toBe(116);
  });
});
