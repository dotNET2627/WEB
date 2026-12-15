export interface PortalOriginRequest {
  headers: Pick<Headers, "get">;
  nextUrl: { origin: string };
}

export interface PortalOriginEnv {
  PORTAL_ORIGIN?: string;
  PORTAL_TRUST_PROXY?: string;
  [key: string]: string | undefined;
}

const UNSAFE_HOST_CHARS = /[\s,/\\@?#*\u0000-\u001f\u007f]/;
const CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f]/;

function parseStrictOrigin(raw: string | null | undefined): string | null {
  if (!raw || raw === "null" || raw.includes("*") || CONTROL_OR_SPACE.test(raw)) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.pathname !== "/" ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      return null;
    }
    return parsed.origin === raw ? parsed.origin : null;
  } catch {
    return null;
  }
}

function parsePinnedOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/$/, "");
  return parseStrictOrigin(trimmed);
}

function parseSingleProto(raw: string): "http" | "https" | null {
  const lower = raw.toLowerCase();
  return lower === "http" || lower === "https" ? lower : null;
}

function parseUrlProto(origin: string): "http" | "https" | null {
  const parsed = parseStrictOrigin(origin);
  if (!parsed) return null;
  return parsed.startsWith("https:") ? "https" : "http";
}

function buildOrigin(proto: "http" | "https", rawHost: string): string | null {
  if (!rawHost || UNSAFE_HOST_CHARS.test(rawHost)) {
    return null;
  }
  try {
    const parsed = new URL(`${proto}://${rawHost}`);
    if (
      parsed.protocol !== `${proto}:` ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.pathname !== "/" ||
      parsed.search !== "" ||
      parsed.hash !== "" ||
      !parsed.hostname
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveExpectedPortalOrigin(
  request: PortalOriginRequest,
  env: PortalOriginEnv = process.env
): string | null {
  const configured = env.PORTAL_ORIGIN?.trim();
  if (configured) {
    return parsePinnedOrigin(configured);
  }

  if (env.PORTAL_TRUST_PROXY === "true") {
    const forwardedProtoHeader = request.headers.get("x-forwarded-proto");
    const proto = forwardedProtoHeader !== null
      ? parseSingleProto(forwardedProtoHeader)
      : parseUrlProto(request.nextUrl.origin);
    if (!proto) return null;

    const hostHeader = request.headers.get("host");
    const hostOrigin = hostHeader !== null ? buildOrigin(proto, hostHeader) : null;
    if (hostHeader !== null && !hostOrigin) return null;

    const forwardedHostHeader = request.headers.get("x-forwarded-host");
    if (forwardedHostHeader !== null) {
      const forwardedOrigin = buildOrigin(proto, forwardedHostHeader);
      if (!forwardedOrigin) return null;
      if (hostOrigin && forwardedOrigin !== hostOrigin) return null;
      return forwardedOrigin;
    }

    return hostOrigin ?? parseStrictOrigin(request.nextUrl.origin);
  }

  return parseStrictOrigin(request.nextUrl.origin);
}

export function isSamePortalOrigin(
  request: PortalOriginRequest,
  env: PortalOriginEnv = process.env
): boolean {
  const origin = parseStrictOrigin(request.headers.get("origin"));
  if (!origin) return false;

  const expected = resolveExpectedPortalOrigin(request, env);
  return expected !== null && origin === expected;
}
