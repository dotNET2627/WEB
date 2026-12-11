export interface TopProcedureStat {
  procedureName: string;
  count: number;
  totalEstimatedRevenue: number;
}

export interface ClinicalAnalytics {
  totalPlans: number;
  completedPlans: number;
  inProgressPlans: number;
  pausedPlans: number;
  cancelledPlans: number;
  completionRatePercent: number;
  totalProcedures: number;
  topProcedures: TopProcedureStat[];
}
