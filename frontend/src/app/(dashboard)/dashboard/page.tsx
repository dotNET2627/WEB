"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { OperationsOverviewView } from "@/features/reports/OperationsOverviewView";
import { useAuth } from "@/hooks/useAuth";

export default function DashboardPage() {
  const { isLoading, hasPermission } = useAuth();
  const router = useRouter();
  const canView = hasPermission("reports.view");
  useEffect(() => {
    if (!isLoading && !canView) router.replace("/reception-appointments");
  }, [isLoading, canView, router]);
  if (!isLoading && !canView) return null;
  return <OperationsOverviewView />;
}
