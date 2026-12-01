export class PortalError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

export async function requestPortal<T>(resource: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/portal/${resource}`, { ...init, cache: "no-store" });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new PortalError(response.status, problem?.detail ||
      (response.status === 429 ? "Quá nhiều yêu cầu. Hãy thử lại sau." : "Không thể thực hiện yêu cầu. Hãy thử lại."), problem?.title);
  }
  return response.status === 204 ? undefined as T : await response.json();
}
