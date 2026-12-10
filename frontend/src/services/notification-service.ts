import { apiClient } from "@/lib/api-client";
import type { NotificationListResponse } from "@/types/notification";

export const notificationService = {
  getNotifications: (limit = 20) =>
    apiClient.get<{ data: NotificationListResponse }>(`/api/v1/notifications?limit=${limit}`),

  markAsRead: (notificationId: string) =>
    apiClient.patch<{ data: boolean }, Record<string, never>>(
      `/api/v1/notifications/${notificationId}/read`,
      {}
    ),

  markAllAsRead: () =>
    apiClient.patch<{ data: boolean }, Record<string, never>>(
      "/api/v1/notifications/read-all",
      {}
    ),
};
