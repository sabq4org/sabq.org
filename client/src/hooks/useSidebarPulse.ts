import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { SIDEBAR_PULSE_REFRESH_MS, type SidebarPulseResponse } from "@shared/sidebarPulse";

export const SIDEBAR_PULSE_URL = "/api/admin/sidebar-pulse";

/**
 * أرقام «القائمة الجانبية الحية»: طلب واحد كل دقيقة، ويتوقف حين يختفي التبويب.
 * null حين يفشل الطلب أو يُطفأ المفتاح — تبقى القائمة بلا أرقام.
 */
export function useSidebarPulse(enabled: boolean, userId: string | null | undefined): SidebarPulseResponse | null {
  const { data } = useQuery<SidebarPulseResponse | null>({
    queryKey: [SIDEBAR_PULSE_URL, userId],
    queryFn: () => apiRequest<SidebarPulseResponse>(SIDEBAR_PULSE_URL, { silent: true }),
    enabled: enabled && Boolean(userId),
    refetchInterval: SIDEBAR_PULSE_REFRESH_MS,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
    retry: false,
  });
  return data && data.enabled ? data : null;
}
