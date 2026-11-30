/** خطط التغطية في «تقويم سبق»: أنواع الردود ومفاتيح الاستعلام. */
import { queryClient } from "@/lib/queryClient";
import type { CoverageTaskStatus, CoverageTaskType, OccasionKind, PlanReadiness } from "@shared/coveragePlan";

export interface OccasionRef {
  kind: OccasionKind;
  id: string;
  /** YYYY-MM-DD */
  date: string;
}

export interface RadarItem extends OccasionRef {
  title: string;
  category: string;
  importance: number | null;
  planId: string | null;
  readiness: PlanReadiness;
}

export interface CoverageTaskView {
  id: string;
  planId: string;
  title: string;
  taskType: CoverageTaskType;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string;
  status: CoverageTaskStatus;
  articleId: string | null;
  articleTitle: string | null;
  notes: string | null;
  remindersSent: Record<string, string>;
}

export interface PlanDetail {
  occasion: RadarItem & { title: string };
  plan: { id: string; skipped: boolean } | null;
  tasks: CoverageTaskView[];
  readiness: PlanReadiness;
  daysUntil: number;
}

export interface AssignableUser {
  id: string;
  name: string;
  role: string;
}

export interface MyTask extends CoverageTaskView {
  occasionKind: OccasionKind;
  occasionId: string;
  occasionTitle: string;
  occurrenceDate: string;
}

export interface ArchiveItem {
  id: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  articleType: string;
  publishedAt: string | null;
  year: number;
}

export interface CoverageAngle {
  id: string;
  taskType: CoverageTaskType;
  title: string;
  summary: string | null;
  status: string;
}

export interface LoadResponse {
  days: string[];
  rows: Array<{ assigneeId: string | null; name: string | null; role: string | null; perDay: number[]; total: number; busyDays: number }>;
  totals: number[];
  totalTasks: number;
  unassigned: number;
  occasions: Array<{ kind: OccasionKind; id: string; title: string; date: string; state: string }>;
}

export function planQueryKey(ref: OccasionRef) {
  return ["/api/coverage/plan", { kind: ref.kind, id: ref.id, date: ref.date }] as const;
}

/** بعد أي تعديل على خطة: الخطة، والرادار، ومهامي، والضغط. */
export function invalidateCoverage() {
  void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/coverage") });
}

export const ROLE_LABELS_AR: Record<string, string> = {
  system_admin: "مدير النظام",
  admin: "مدير",
  editor: "محرر",
  content_manager: "مدير محتوى",
  reporter: "مراسل",
  opinion_author: "كاتب رأي",
  media_manager: "الوسائط",
};

export function initialOf(name: string | null | undefined): string {
  const n = (name || "").trim();
  return n ? n[0] : "+";
}
