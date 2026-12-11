export type NotificationType = "General" | "TreatmentPlanCompleted" | "FollowUpRecallDue";

export interface AppNotification {
  id: string;
  clinicId: string;
  recipientUserId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: AppNotification[];
  unreadCount: number;
}
