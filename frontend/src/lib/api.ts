export type ApiErrorBody = Record<string, string[] | string>;

export class ApiError extends Error {
  status: number;
  body: ApiErrorBody | null;

  constructor(status: number, body: ApiErrorBody | null) {
    super(`Erro ${status} na API`);
    this.status = status;
    this.body = body;
  }
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((item) => item.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

async function ensureCsrfToken(): Promise<string | null> {
  let token = getCookie("csrftoken");
  if (!token) {
    await fetch("/api/auth/csrf/", { credentials: "same-origin" });
    token = getCookie("csrftoken");
  }
  return token;
}

type ApiOptions = {
  method?: string;
  body?: unknown;
};

export async function apiFetch<T = unknown>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  const body = options.body;
  const isFormData = body instanceof FormData;

  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const token = await ensureCsrfToken();
    if (token) headers["X-CSRFToken"] = token;
  }

  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: isFormData ? body : JSON.stringify(body),
  });

  if (response.status === 204) return undefined as T;

  let data: ApiErrorBody | null = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) throw new ApiError(response.status, data);
  return data as T;
}
