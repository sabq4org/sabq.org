import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MonthlyReportMetrics } from "@shared/contentDutyMonthlyReport";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";

export const MONTHLY_REPORTS_URL = "/api/admin/content-duty/monthly-reports";

export interface MonthlyReportListItem {
  id: string;
  userId: string;
  month: string;
  status: "draft" | "approved";
  generatedAt: string;
  approvedAt: string | null;
  hasAi: boolean;
  name: string;
  initial: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  worked: number;
  published: number;
  sharePct: number | null;
  onTimePct: number | null;
}

export interface MonthlyReportListResponse {
  access: "lead" | "self";
  month: string | null;
  months: string[];
  reports: MonthlyReportListItem[];
}

export interface MonthlyReportDetail {
  id: string;
  userId: string;
  month: string;
  status: "draft" | "approved";
  metrics: MonthlyReportMetrics;
  aiSummary: string | null;
  aiModel: string | null;
  aiGeneratedAt: string | null;
  managerNote: string | null;
  colleagueComment: string | null;
  colleagueCommentedAt: string | null;
  generatedAt: string;
  approvedAt: string | null;
  approvedByName: string | null;
}

export function useMonthlyReports(month: string | null) {
  const { user } = useAuth();
  const url = month ? `${MONTHLY_REPORTS_URL}?month=${encodeURIComponent(month)}` : MONTHLY_REPORTS_URL;
  return useQuery<MonthlyReportListResponse>({
    queryKey: [MONTHLY_REPORTS_URL, user?.id, month],
    queryFn: () => apiRequest<MonthlyReportListResponse>(url, { silent: true }),
    enabled: Boolean(user?.id),
  });
}

export function useMonthlyReport(id: string | undefined) {
  const { user } = useAuth();
  return useQuery<{ access: "lead" | "self"; report: MonthlyReportDetail }>({
    queryKey: [MONTHLY_REPORTS_URL, "one", user?.id, id],
    queryFn: () => apiRequest(`${MONTHLY_REPORTS_URL}/${encodeURIComponent(id as string)}`, { silent: true }),
    enabled: Boolean(user?.id && id),
  });
}

export function useMonthlyReportActions(id: string | undefined) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: [MONTHLY_REPORTS_URL] });
  const call = (path: string, method: string, body: unknown) =>
    apiRequest<{ report: MonthlyReportDetail }>(`${MONTHLY_REPORTS_URL}/${encodeURIComponent(id as string)}${path}`, {
      method,
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    });
  return {
    save: useMutation({ mutationFn: (b: { managerNote?: string | null; aiSummary?: string | null }) => call("", "PATCH", b), onSuccess: done }),
    ai: useMutation({ mutationFn: () => call("/ai", "POST", {}), onSuccess: done }),
    status: useMutation({ mutationFn: (status: "draft" | "approved") => call("/status", "POST", { status }), onSuccess: done }),
    comment: useMutation({ mutationFn: (comment: string | null) => call("/comment", "POST", { comment }), onSuccess: done }),
  };
}

export function useGenerateMonthlyReports() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (month: string) =>
      apiRequest<{ generated: number; skippedApproved: number }>(`${MONTHLY_REPORTS_URL}/generate`, {
        method: "POST",
        body: JSON.stringify({ month }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [MONTHLY_REPORTS_URL] }),
  });
}
