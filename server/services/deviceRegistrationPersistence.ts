import { eq } from "drizzle-orm";
import { pushDevices } from "@shared/schema";
import { db } from "../db";
import { resolveGenericDeviceRegistrationPolicy } from "./deviceRegistrationPolicy";

interface NewDeviceRegistration {
  finalToken: string;
  tokenProvider: string;
  effectiveUserId: string | null;
  sessionUserId?: string | null;
  untrustedBodyUserId?: unknown;
  platform: string;
  deviceName?: string;
  osVersion?: string;
  appVersion?: string;
  locale: string;
  timezone?: string;
  bundleId?: unknown;
  safeBundleId?: string;
  installationId?: string;
}

type PushDeviceInsert = typeof pushDevices.$inferInsert;
type PushDeviceUpdate = Partial<PushDeviceInsert>;

async function insertDevice(
  values: PushDeviceInsert,
): Promise<{ id: string } | undefined> {
  const [row] = await db
    .insert(pushDevices)
    .values(values)
    .onConflictDoNothing({ target: pushDevices.deviceToken })
    .returning({ id: pushDevices.id });
  return row;
}

/**
 * Inserts a device token without a SELECT/INSERT race. A concurrent winner is
 * re-read and updated using the same identity policy as the regular update
 * path, so an untrusted body can never claim another member's token.
 */
export async function registerNewDeviceAtomically(
  input: NewDeviceRegistration,
): Promise<{ id: string }> {
  const insertPayload: PushDeviceInsert = {
    deviceToken: input.finalToken,
    tokenProvider: input.tokenProvider,
    userId: input.effectiveUserId,
    platform: input.platform,
    deviceName: input.deviceName,
    osVersion: input.osVersion,
    appVersion: input.appVersion,
    locale: input.locale,
    timezone: input.timezone,
    ...(input.safeBundleId ? { bundleId: input.safeBundleId } : {}),
  };

  let inserted: { id: string } | undefined;
  try {
    inserted = await insertDevice({
      ...insertPayload,
      ...(input.installationId ? { installationId: input.installationId } : {}),
    });
  } catch (error) {
    if (!/installation_id/i.test(String((error as Error)?.message ?? error))) throw error;
    console.warn("[Mobile API] devices/register: installation_id missing — inserting without it");
    inserted = await insertDevice(insertPayload);
  }
  if (inserted) return inserted;

  const [winner] = await db
    .select()
    .from(pushDevices)
    .where(eq(pushDevices.deviceToken, input.finalToken))
    .limit(1);
  if (!winner) throw new Error("DEVICE_TOKEN_CONFLICT_WITHOUT_WINNER");

  const policy = resolveGenericDeviceRegistrationPolicy({
    sessionUserId: input.sessionUserId,
    untrustedBodyUserId: input.untrustedBodyUserId,
    requestedBundleId: input.bundleId,
    existingBundleId: winner.bundleId,
  });
  const updatePayload: PushDeviceUpdate = {
    userId: policy.effectiveUserId,
    tokenProvider: input.tokenProvider,
    platform: input.platform,
    deviceName: input.deviceName,
    osVersion: input.osVersion,
    appVersion: input.appVersion,
    locale: input.locale,
    timezone: input.timezone,
    ...(policy.bundleIdUpdate !== undefined ? { bundleId: policy.bundleIdUpdate } : {}),
    isActive: true,
    lastActiveAt: new Date(),
    updatedAt: new Date(),
  };
  try {
    await db.update(pushDevices).set({
      ...updatePayload,
      ...(input.installationId ? { installationId: input.installationId } : {}),
    } as PushDeviceUpdate).where(eq(pushDevices.deviceToken, input.finalToken));
  } catch (error) {
    if (!/installation_id/i.test(String((error as Error)?.message ?? error))) throw error;
    await db.update(pushDevices).set(updatePayload)
      .where(eq(pushDevices.deviceToken, input.finalToken));
  }
  return { id: winner.id };
}
