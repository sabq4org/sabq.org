import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AnnouncementData, CelebrationModeState } from "./model";

const ANNOUNCEMENT_QUERY = ["/api/system/announcement"];
const CELEBRATION_QUERY = ["/api/celebration-mode"];

export function useAnnouncement() {
  const query = useQuery<AnnouncementData>({ queryKey: ANNOUNCEMENT_QUERY });
  const save = useMutation({
    mutationFn: (data: AnnouncementData) =>
      apiRequest("/api/system/announcement", {
        method: "POST",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ANNOUNCEMENT_QUERY }),
  });
  return { data: query.data ?? null, isLoading: query.isLoading, isError: query.isError, save };
}

export function useCelebration() {
  const query = useQuery<CelebrationModeState>({ queryKey: CELEBRATION_QUERY });
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest("/api/celebration-mode", {
        method: "POST",
        body: JSON.stringify({ enabled, years: query.data?.years || 19 }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CELEBRATION_QUERY }),
  });
  return { data: query.data ?? null, years: query.data?.years || 19, save };
}
