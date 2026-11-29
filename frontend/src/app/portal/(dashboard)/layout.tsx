import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { PatientShell } from "@/components/portal/patient-shell";

export default async function PatientDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!(await cookies()).has(PORTAL_COOKIE)) redirect("/portal/login");
  return <PatientShell>{children}</PatientShell>;
}
