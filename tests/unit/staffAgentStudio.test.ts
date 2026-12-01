// «شبكة البوتات» في تطبيق مكتب سبق: /api/v1/staff/agent-studio/* (server/routes/staffAgentStudio.ts).
// يثبت: الصلاحيات (view/chat/manage)، ورفض الحسابات الخارجية، وأن المحادثة و«نفّذ» تمر بهوية الموظف نفسه.
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStaffCapabilities, type StaffCapabilities } from "../../shared/staffApp";

const mocks = vi.hoisted(() => ({
  getOverview: vi.fn(),
  listMessages: vi.fn(),
  chat: vi.fn(),
  runCapability: vi.fn(),
  decideAction: vi.fn(),
  updateAgent: vi.fn(),
  getDeskAgents: vi.fn(),
}));

vi.mock("../../server/services/agentStudio", () => {
  class AgentStudioError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return { ...mocks, AgentStudioError };
});
vi.mock("../../server/services/deskAgentsService", () => ({ getDeskAgents: mocks.getDeskAgents }));

import { registerStaffAgentStudioRoutes } from "../../server/routes/staffAgentStudio";

const BOT = "11111111-2222-3333-4444-555555555555";
const ACTION = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function caps(over: Partial<StaffCapabilities> = {}): StaffCapabilities {
  return { ...emptyStaffCapabilities(), ...over };
}

let current: StaffCapabilities = caps();

const app = express();
app.use(express.json());
const router = express.Router();
registerStaffAgentStudioRoutes(router, {
  requireStaffAuth: (req: Request, _res: Response, next: NextFunction) => {
    (req as Request & { staffAuth?: unknown }).staffAuth = {
      user: { id: "staff-1" },
      roles: ["admin"],
      capabilities: current,
    };
    next();
  },
  sendError: (res, status, body) => res.status(status).json(body),
});
app.use("/api/v1/staff", router);
const server = createServer(app);
let base = "";

const call = (method: string, path: string, body?: unknown) =>
  fetch(`${base}/api/v1/staff${path}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

beforeEach(() => {
  vi.clearAllMocks();
  current = caps({ canAgentStudio: { view: true, chat: true, manage: true }, canSystemHealth: true });
  mocks.getOverview.mockResolvedValue({ ready: true, paused: false, agents: [], counts: { running: 0, waiting: 1, error: 0, paused: 0 }, costTodayUsd: 0, costMonthUsd: 0 });
  mocks.getDeskAgents.mockResolvedValue({ generatedAt: "2026-12-01T10:00:00Z", agents: [] });
  mocks.listMessages.mockResolvedValue([{ id: "m1" }]);
});

describe("شبكة البوتات — الصلاحيات", () => {
  it("يرفض من لا يملك agent_studio.view (ومنهم الناشر الخارجي بصلاحيات فارغة)", async () => {
    current = emptyStaffCapabilities();
    const res = await call("GET", "/agent-studio");
    expect(res.status).toBe(403);
    expect(mocks.getOverview).not.toHaveBeenCalled();
  });

  it("المشاهدة وحدها لا تكفي للمحادثة أو «نفّذ» أو الإيقاف", async () => {
    current = caps({ canAgentStudio: { view: true, chat: false, manage: false } });
    expect((await call("POST", `/agent-studio/agents/${BOT}/messages`, { text: "مرحبا" })).status).toBe(403);
    expect((await call("POST", `/agent-studio/agents/${BOT}/actions/${ACTION}/decide`, { decision: "confirm" })).status).toBe(403);
    expect((await call("PATCH", `/agent-studio/agents/${BOT}/status`, { status: "paused" })).status).toBe(403);
    expect(mocks.chat).not.toHaveBeenCalled();
    expect(mocks.decideAction).not.toHaveBeenCalled();
    expect(mocks.updateAgent).not.toHaveBeenCalled();
  });
});

describe("شبكة البوتات — المسارات", () => {
  it("GET يعيد الاستوديو والغرفة والكتالوج في طلب واحد", async () => {
    const res = await call("GET", "/agent-studio");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.capabilities).toEqual({ view: true, chat: true, manage: true });
    expect(body.studio.counts.waiting).toBe(1);
    expect(body.room).toEqual({ generatedAt: "2026-12-01T10:00:00Z", agents: [] });
    expect(body.catalog.length).toBeGreaterThan(0);
    expect(body.catalog[0]).toHaveProperty("sampleQuestionAr");
  });

  it("الغرفة لا تُسقط الشاشة إن تعذرت قراءتها", async () => {
    mocks.getDeskAgents.mockRejectedValue(new Error("db down"));
    const res = await call("GET", "/agent-studio");
    expect(res.status).toBe(200);
    expect((await res.json()).room).toBeNull();
  });

  it("المحادثة تمر بهوية الموظف وتعيد المحادثة كاملة", async () => {
    const res = await call("POST", `/agent-studio/agents/${BOT}/messages`, { text: "  وش أقدم مادة؟ " });
    expect(res.status).toBe(200);
    expect(mocks.chat).toHaveBeenCalledWith(BOT, "وش أقدم مادة؟", "staff-1");
    expect((await res.json()).messages).toEqual([{ id: "m1" }]);
  });

  it("«نفّذ» يمر بمن طلبه فقط (هوية الموظف تُمرَّر للخدمة)", async () => {
    mocks.decideAction.mockResolvedValue({ id: ACTION, status: "executed" });
    const res = await call("POST", `/agent-studio/agents/${BOT}/actions/${ACTION}/decide`, { decision: "confirm" });
    expect(res.status).toBe(200);
    expect(mocks.decideAction).toHaveBeenCalledWith(BOT, ACTION, "confirm", expect.objectContaining({ userId: "staff-1" }));
  });

  it("خطأ الخدمة يصل برسالته وحالته", async () => {
    const { AgentStudioError } = await import("../../server/services/agentStudio");
    mocks.decideAction.mockRejectedValue(new AgentStudioError(403, "هذا الطلب لا يقرره إلا من طلبه"));
    const res = await call("POST", `/agent-studio/agents/${BOT}/actions/${ACTION}/decide`, { decision: "confirm" });
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe("هذا الطلب لا يقرره إلا من طلبه");
  });

  it("معرّف غير صالح = 404 قبل الخدمة، وحقل غير معروف = 400", async () => {
    expect((await call("GET", "/agent-studio/agents/../messages")).status).toBe(404);
    expect((await call("GET", "/agent-studio/agents/abc/messages")).status).toBe(404);
    expect((await call("POST", `/agent-studio/agents/${BOT}/run`, { capabilityKey: "drafts", extra: 1 })).status).toBe(400);
    expect(mocks.listMessages).not.toHaveBeenCalled();
    expect(mocks.runCapability).not.toHaveBeenCalled();
  });

  it("الإيقاف المؤقت يغيّر الحالة وحدها", async () => {
    const res = await call("PATCH", `/agent-studio/agents/${BOT}/status`, { status: "paused" });
    expect(res.status).toBe(200);
    expect(mocks.updateAgent).toHaveBeenCalledWith(BOT, { status: "paused" });
  });
});
