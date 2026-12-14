export const PORTAL_COOKIE = "dental_patient_session";
export const PORTAL_PROFILE_COOKIE = "portal_profile";
export const PORTAL_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PortalAuthMode = "login" | "register";

export function portalDestination(value: unknown) {
  return value === "/portal/booking" ? "/portal/booking" : "/portal/dashboard";
}

function returnQuery(value: unknown) {
  return portalDestination(value) === "/portal/booking" ? "?returnUrl=%2Fportal%2Fbooking" : "";
}

export function portalAuthPath(mode: PortalAuthMode, returnUrl?: unknown) {
  return "/portal/" + mode + returnQuery(returnUrl);
}

export function portalAccountPath(returnUrl?: unknown) {
  return "/portal/account" + returnQuery(returnUrl);
}
