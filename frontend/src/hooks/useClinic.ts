"use client";

import { useEffect, useState } from "react";
import { clinicService } from "@/services/clinic-service";
import type { Clinic } from "@/types/clinic";

export function useClinic(clinicId?: string | null) {
  const [loaded, setLoaded] = useState<{ id: string; clinic: Clinic }>();

  useEffect(() => {
    if (!clinicId) return;
    let active = true;
    clinicService.getClinicById(clinicId)
      .then((clinic) => { if (active) setLoaded({ id: clinicId, clinic }); })
      .catch(() => {});
    return () => { active = false; };
  }, [clinicId]);

  return loaded && loaded.id === clinicId ? loaded.clinic : undefined;
}
