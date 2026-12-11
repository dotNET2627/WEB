import { apiClient } from "@/lib/api-client";
import type { ClinicalAnalytics } from "@/types/analytics";

export interface GetClinicalAnalyticsParams {
  fromDate?: string;
  toDate?: string;
  topLimit?: number;
}

export const analyticsService = {
  getClinicalAnalytics: (params?: GetClinicalAnalyticsParams) => {
    const search = new URLSearchParams();
    if (params?.fromDate) search.set("fromDate", params.fromDate);
    if (params?.toDate) search.set("toDate", params.toDate);
    if (params?.topLimit) search.set("topLimit", String(params.topLimit));
    const qs = search.toString();
    return apiClient.get<{ data: ClinicalAnalytics }>(
      `/api/v1/analytics/clinical${qs ? `?${qs}` : ""}`
    );
  },
};
