// «مكتب سبق» على الويب (sabq.org/desk، 2026-11-30): طلبات واجهة ‎/api/desk‎.
// هي نفس خدمات ‎/api/v1/staff‎ لتطبيق الديسك، لكن بجلسة الويب (Passport + CSRF)
// لا بـ Bearer. الأنواع من shared/ حيث توجد، وما يبنيه الخادم مباشرة معرّف هنا.

import { apiRequest } from "@/lib/queryClient";
import type {
  StaffAlertPrefs,
  StaffCapabilities,
  StaffInboxItem,
  StaffOpinionBoard,
  StaffOpinionItem,
  StaffOpinionPrepJob,
} from "@shared/staffApp";
import type { StaffNewsBoard, StaffNewsPreview } from "@shared/staffNews";
import type { StaffDeskNotificationsResponse } from "@shared/staffNotifications";
import type { StaffDeskCountsResponse } from "@shared/staffDeskCounts";
import type { DeskAgentsResponse } from "@shared/deskAgents";
import type { EditRequestContentEdit, EditRequestField, EditRequestProposal } from "@shared/articleEditRequests";

export const DESK_API = "/api/desk";

export function deskPath(path: string): string {
  return `${DESK_API}${path.startsWith("/") ? path : `/${path}`}`;
}

/** GET صامت: 401 لا يحوّل الصفحة، والمكتب يعرض شاشة الدخول بنفسه. */
export function deskGet<T>(path: string): Promise<T> {
  return apiRequest<T>(deskPath(path), { silent: true });
}

export function deskSend<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(deskPath(path), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
  });
}

export function errorText(error: unknown, fallback = "تعذر تنفيذ الطلب"): string {
  if (error instanceof Error && error.message) {
    const m = error.message.match(/^\d{3}: (.*)$/s);
    if (m) {
      try {
        const parsed = JSON.parse(m[1]) as { message?: string };
        if (parsed?.message) return parsed.message;
      } catch {
        /* نص خام */
      }
      return fallback;
    }
    return error.message;
  }
  return fallback;
}

// ── الأنواع التي يبنيها الخادم مباشرة ───────────────────────────────

export interface DeskMe {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
  role: string | null;
  roles: string[];
  capabilities: StaffCapabilities;
  alertPrefs: StaffAlertPrefs;
}

export interface DeskInboxPage {
  items: StaffInboxItem[];
  nextCursor: string | null;
}

export interface DeskSocialDetail {
  post: {
    id: string;
    status: string;
    text: string;
    scheduledAt: string | null;
    publishedAt: string | null;
    externalPostUrl: string | null;
    lastError: string | null;
    createdAt: string;
  };
  preview: {
    composedText: string;
    weightedLength: number;
    maxLength: number;
    valid: boolean;
    imageUrl: string | null;
    mediaKind: string;
    mediaUrls: string[];
  };
  author: { id: string; name: string | null } | null;
  agency: { id: string; name: string | null } | null;
  article: { id: string; title: string | null; url: string | null; imageUrl: string | null } | null;
}

export interface DeskOpinionDetail {
  item: StaffOpinionItem;
  nextSlot: string | null;
}

export interface DeskOpinionContent {
  id: string;
  title: string;
  subtitle: string | null;
  status: string;
  reviewNotes: string | null;
  content: string;
  excerpt: string | null;
  imageUrl: string | null;
  category: { id: string; name: string } | null;
  aiSummary: string | null;
  updatedAt: string | null;
  publicUrl: string | null;
}

export interface DeskEditRequestDetail {
  request: {
    id: string;
    articleId: string;
    status: string;
    urgent: boolean;
    note: string | null;
    requesterName: string;
    proposed: EditRequestProposal;
    createdAt: string;
  };
  article: {
    id: string;
    title: string;
    subtitle: string | null;
    status: string;
    imageUrl: string | null;
    albumImages: string[];
  };
  fields: EditRequestField[];
  contentEdits: Array<EditRequestContentEdit & { found: boolean }>;
}

export interface DeskTicketDetail {
  ticket: {
    id: string;
    title: string;
    status: "open" | "answered" | "closed";
    createdAt: string;
    sender?: { name?: string | null } | null;
    writerFirstName?: string | null;
    writerLastName?: string | null;
  };
  messages: Array<{
    id: string;
    senderRole: string;
    message: string;
    createdAt: string;
    senderName: string | null;
  }>;
  writerContext: { summary?: string | null } | null;
}

export interface DeskHealth {
  generatedAt: string;
  summary: { status: "ok" | "partial" | "down"; title: string; detail: string };
  models: Array<{
    provider: string;
    providerLabel: string;
    modelId: string;
    status: "up" | "degraded" | "down";
    lastCheckAt: string | null;
    requests24h: number;
    failures24h: number;
    lastError: { code: string | null; message: string | null } | null;
  }>;
  budgets: Array<{ id: string; label: string; limitUsd: number; spentUsd: number; percent: number }>;
}

export interface DeskAlerts {
  generatedAt: string;
  counts: { urgent: number; info: number };
  items: Array<{
    id: string;
    kind: string;
    severity: "urgent" | "info";
    title: string;
    body: string;
    occurredAt: string;
    action: { type: "retry_social"; postId: string } | { type: "open_system" } | null;
  }>;
}

export interface DeskBalance {
  provider: string;
  label: string;
  kind: string;
  unit: string;
  state: string;
  amount: number | null;
  total: number | null;
  fraction: number | null;
  daysLeft: number | null;
  threshold: { low: number; critical: number };
  monthSpend: number | null;
  error: string | null;
}

export interface DeskBalances {
  generatedAt: string;
  summary: { critical: number; low: number; text: string };
  providers: DeskBalance[];
  canManage: boolean;
}

export type {
  DeskAgentsResponse,
  StaffDeskCountsResponse,
  StaffDeskNotificationsResponse,
  StaffInboxItem,
  StaffNewsBoard,
  StaffNewsPreview,
  StaffOpinionBoard,
  StaffOpinionItem,
  StaffOpinionPrepJob,
  StaffAlertPrefs,
};
