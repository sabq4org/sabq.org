import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  returning: vi.fn(),
  limit: vi.fn(),
  updateWhere: vi.fn(),
  insertValues: vi.fn(),
  updateSet: vi.fn(),
}));

vi.mock("../../server/db", () => ({
  db: {
    insert: vi.fn(() => ({
      values: (values: unknown) => {
        mocks.insertValues(values);
        return {
          onConflictDoNothing: vi.fn(() => ({ returning: mocks.returning })),
        };
      },
    })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({ limit: mocks.limit })),
      })),
    })),
    update: vi.fn(() => ({
      set: (values: unknown) => {
        mocks.updateSet(values);
        return { where: mocks.updateWhere };
      },
    })),
  },
}));

import { registerNewDeviceAtomically } from "../../server/services/deviceRegistrationPersistence";

const input = {
  finalToken: "device-token",
  tokenProvider: "apns",
  effectiveUserId: "member-1",
  sessionUserId: "member-1",
  untrustedBodyUserId: "forged-member",
  platform: "ios",
  locale: "ar",
  bundleId: "com.sabq.sabqorg",
  safeBundleId: "com.sabq.sabqorg",
  installationId: "installation-1",
};

describe("atomic device registration persistence", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates the concurrent winner instead of returning a unique violation", async () => {
    mocks.returning.mockResolvedValueOnce([]);
    mocks.limit.mockResolvedValueOnce([{ id: "winner-1", bundleId: "com.sabq.sabqorg" }]);
    mocks.updateWhere.mockResolvedValueOnce(undefined);

    await expect(registerNewDeviceAtomically(input)).resolves.toEqual({ id: "winner-1" });

    expect(mocks.returning).toHaveBeenCalledOnce();
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({
      userId: "member-1",
      installationId: "installation-1",
      isActive: true,
    }));
  });

  it("keeps the legacy missing-column fallback atomic", async () => {
    mocks.returning
      .mockRejectedValueOnce(new Error("column installation_id does not exist"))
      .mockResolvedValueOnce([]);
    mocks.limit.mockResolvedValueOnce([{ id: "winner-2", bundleId: null }]);
    mocks.updateWhere
      .mockRejectedValueOnce(new Error("column installation_id does not exist"))
      .mockResolvedValueOnce(undefined);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(registerNewDeviceAtomically(input)).resolves.toEqual({ id: "winner-2" });

    expect(mocks.insertValues).toHaveBeenCalledTimes(2);
    expect(mocks.insertValues.mock.calls[1][0]).not.toHaveProperty("installationId");
    expect(mocks.updateSet).toHaveBeenCalledTimes(2);
    expect(mocks.updateSet.mock.calls[1][0]).not.toHaveProperty("installationId");
  });
});
