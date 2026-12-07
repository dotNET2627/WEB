import { apiClient } from "@/lib/api-client";
import type {
  FollowUpRecall,
  FollowUpRecallStatus,
  UpdateFollowUpRecallStatusRequest,
} from "@/types/recall";

export interface GetRecallsParams {
  status?: FollowUpRecallStatus | "";
  overdueOnly?: boolean;
}

export const recallService = {
  getRecalls: (params?: GetRecallsParams) => {
    const search = new URLSearchParams();
    if (params?.status) search.set("status", params.status);
    if (params?.overdueOnly) search.set("overdueOnly", "true");
    const qs = search.toString();
    return apiClient.get<{ data: FollowUpRecall[] }>(`/api/v1/recalls${qs ? `?${qs}` : ""}`);
  },

  generateRecall: (treatmentStepId: string, intervalDays = 180) =>
    apiClient.post<{ data: string }, { treatmentStepId: string; intervalDays: number }>(
      "/api/v1/recalls/generate",
      { treatmentStepId, intervalDays }
    ),

  updateStatus: (recallId: string, payload: UpdateFollowUpRecallStatusRequest) =>
    apiClient.patch<{ data: boolean }, UpdateFollowUpRecallStatusRequest>(
      `/api/v1/recalls/${recallId}/status`,
      payload
    ),
};
