// 2026-12-23: صاحب طلب ناشر دخل سبق بحساب Google بعد إرسال الطلب بثوانٍ، فأُنشئ له حساب
// قارئ بنفس البريد وتعطل زر القبول. القبول يحوّل حساب القارئ نفسه إلى ناشر، ويبقى
// ممنوعًا لحسابات الفريق والوكالات والموقوفة.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { is, SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, PgDialect, type PgTable } from "drizzle-orm/pg-core";
import bcrypt from "bcrypt";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  publisherApplications,
  publisherCreditLogs,
  publisherCredits,
  publishers,
  roles,
  userRoles,
  users,
} from "@shared/schema";

const holder = vi.hoisted(() => ({ db: null as any, revoke: vi.fn(async (_id: string) => undefined), clearPerms: vi.fn() }));
vi.mock("../../server/db", () => ({
  db: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === "function" ? holder.db[key].bind(holder.db) : holder.db[key]) }),
}));
vi.mock("../../server/auth", () => ({ invalidateAllUserSessions: holder.revoke }));
vi.mock("../../server/rbac", () => ({ invalidateUserPermissionCache: holder.clearPerms }));

import { approvePublisherApplication, listPublisherApplications } from "../../server/services/publisherApplicationService";

const url = process.env.EDITORIAL_LIST_TEST_DATABASE_URL ?? process.env.SESSION_REVOCATION_TEST_URL;
const local = url && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
const schema = `test_publisher_upgrade_${randomUUID().replaceAll("-", "")}`;
const tables = [users, roles, userRoles, publishers, publisherApplications, publisherCredits, publisherCreditLogs];
let admin: pg.Pool;
let pool: pg.Pool;

/** جداول من تعريف shared/schema نفسه (بلا مفاتيح أجنبية) حتى لا تتخلف عنه. */
function ddl(table: PgTable): string {
  const dialect = new PgDialect();
  const { name, columns } = getTableConfig(table);
  const cols = columns.map((c) => {
    const value = c.default;
    const fallback = value === undefined
      ? ""
      : is(value, SQL)
        ? ` default ${dialect.sqlToQuery(value).sql}`
        : ` default '${typeof value === "object" ? JSON.stringify(value) : String(value)}'`;
    return `"${c.name}" ${c.getSQLType()}${c.primary ? " primary key" : ""}${c.notNull ? " not null" : ""}${fallback}`;
  });
  return `create table "${name}" (${cols.join(", ")})`;
}

const settings = { publishingEndsAt: "2027-12-24", autoPublish: false, isActive: true, notes: undefined };

async function apply(email = "writer@example.com") {
  const [row] = await holder.db.insert(publisherApplications).values({
    kind: "individual", agencyName: "سارة العتيبي", contactPerson: "سارة العتيبي", email, loginEmail: email,
    phoneNumber: "+966 55 123 4567", logoUrl: "https://img.example/p", loginFirstName: "سارة", loginLastName: "العتيبي",
    consentAt: new Date(),
  }).returning();
  return row.id as string;
}

async function account(over: Partial<typeof users.$inferInsert> = {}) {
  await holder.db.insert(users).values({
    id: "reader-1", email: "Writer@example.com", role: "reader", authProvider: "google", googleId: "g-1",
    firstName: "Sara", emailVerified: true, ...over,
  });
}

const user = async () => (await pool.query("select * from users where id = 'reader-1'")).rows[0];

(local ? describe : describe.skip)("قبول طلب ناشر لبريد له حساب — PostgreSQL", () => {
  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 2000 });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 4 });
    holder.db = drizzle(pool);
    for (const table of tables) await pool.query(ddl(table));
  });
  beforeEach(async () => {
    holder.revoke.mockClear();
    await pool.query("truncate users, roles, user_roles, publishers, publisher_applications, publisher_credits, publisher_credit_logs");
    await pool.query("insert into roles (id, name, name_ar) values ('r-pub', 'publisher', 'ناشر'), ('r-ed', 'editor', 'محرر'), ('r-read', 'reader', 'قارئ')");
  });
  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.end();
  });

  it("upgrades the reader account opened after applying, keeping its Google login", async () => {
    const id = await apply();
    await account();
    const { applications } = await listPublisherApplications();
    expect(applications[0]).toMatchObject({ loginEmailInUse: false, loginEmailReader: true });

    const result = await approvePublisherApplication(id, "admin-1", settings);
    expect(result).toMatchObject({ userId: "reader-1", readerUpgraded: true });

    const row = await user();
    expect(row).toMatchObject({ role: "publisher", google_id: "g-1", first_name: "Sara", last_name: "العتيبي", must_change_password: true, is_profile_complete: true });
    expect(await bcrypt.compare(result.temporaryPassword, row.password_hash)).toBe(true);
    expect((await pool.query("select count(*)::int n from users")).rows[0].n).toBe(1);
    expect((await pool.query("select role_id from user_roles where user_id = 'reader-1'")).rows).toEqual([{ role_id: "r-pub" }]);
    expect((await pool.query("select user_id from publishers")).rows).toEqual([{ user_id: "reader-1" }]);
    expect(holder.revoke).toHaveBeenCalledWith("reader-1");
  });

  it.each(["individual", "organization"])("approves an %s without granting any package", async (kind) => {
    const id = await apply();
    await pool.query("update publisher_applications set kind = $1", [kind]);
    await approvePublisherApplication(id, "admin-1", settings);
    expect((await pool.query("select kind from publishers")).rows).toEqual([{ kind }]);
    expect((await pool.query("select count(*)::int n from publisher_credits")).rows[0].n).toBe(0);
    expect((await pool.query("select count(*)::int n from publisher_credit_logs")).rows[0].n).toBe(0);
  });

  it("still creates a new account when the email is free", async () => {
    const result = await approvePublisherApplication(await apply(), "admin-1", settings);
    expect(result.readerUpgraded).toBe(false);
    const { rows } = await pool.query("select id, email, role, first_name from users");
    expect(rows).toEqual([{ id: result.userId, email: "writer@example.com", role: "publisher", first_name: "سارة" }]);
    expect(holder.revoke).not.toHaveBeenCalled();
  });

  it("drops the phone and 2FA of an account whose email was never verified", async () => {
    const id = await apply();
    await account({ emailVerified: false, googleId: null, authProvider: "local", phoneNumber: "+966500000000", phoneVerified: true, twoFactorEnabled: true, twoFactorSecret: "x" });
    await approvePublisherApplication(id, "admin-1", settings);
    expect(await user()).toMatchObject({ phone_number: null, phone_verified: false, two_factor_enabled: false, two_factor_secret: null, email_verified: true });
  });

  it("drops a phone that is not the applicant's even when the email is verified", async () => {
    const id = await apply();
    await account({ phoneNumber: "+966500000000", phoneVerified: true });
    await approvePublisherApplication(id, "admin-1", settings);
    expect(await user()).toMatchObject({ phone_number: null, phone_verified: false, google_id: "g-1" });
  });

  it("keeps the applicant's own phone on an unverified-email account", async () => {
    const id = await apply();
    await account({ emailVerified: false, phoneNumber: "0551234567", phoneVerified: true });
    await approvePublisherApplication(id, "admin-1", settings);
    expect(await user()).toMatchObject({ phone_number: "0551234567", phone_verified: true });
  });

  it.each([
    ["staff role column", { role: "editor" }, null],
    ["staff role in user_roles", {}, "insert into user_roles (id, user_id, role_id) values ('ur', 'reader-1', 'r-ed')"],
    ["agency member", { linkedPublisherId: "agency-9" }, null],
    ["agency owner", {}, "insert into publishers (id, user_id, agency_name, contact_person, phone_number, email) values ('p9', 'reader-1', 'a', 'b', '1', 'e')"],
    ["banned", { status: "banned" }, null],
    ["suspended", { status: "suspended" }, null],
    ["locked", { accountLocked: true }, null],
    ["deleted", { deletedAt: new Date() }, null],
  ] as const)("refuses to touch a %s account", async (_label, over, extra) => {
    const id = await apply();
    await account(over as Partial<typeof users.$inferInsert>);
    if (extra) await pool.query(extra);
    const before = await user();
    const { applications } = await listPublisherApplications();
    expect(applications[0]).toMatchObject({ loginEmailInUse: true, loginEmailReader: false });
    await expect(approvePublisherApplication(id, "admin-1", settings)).rejects.toMatchObject({ status: 409 });
    expect(await user()).toEqual(before);
    expect((await pool.query("select status from publisher_applications")).rows[0].status).toBe("pending");
  });
});
