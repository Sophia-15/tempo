// Typed HTTP client for the Tempo Go backend (/api/v1).
// Uses HttpOnly session cookies (credentials: 'include') and sends the in-memory CSRF token on mutations.

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetails,
  ) {
    super(problem.detail || problem.title || `HTTP ${status}`);
  }
}

let csrfToken = '';

export function setCsrfToken(token: string) {
  csrfToken = token;
}

export function clearCsrfToken() {
  csrfToken = '';
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { bodyJson?: unknown } = {},
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  let body = init.body;
  if (init.bodyJson !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.bodyJson);
  }
  if (MUTATING.has(method)) {
    headers.set('X-Requested-With', 'fetch');
    if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...init,
    method,
    headers,
    body,
    credentials: 'include',
  });

  if (!res.ok) {
    let problem: ProblemDetails = { status: res.status, title: res.statusText };
    try {
      const ct = res.headers.get('content-type') ?? '';
      if (ct.includes('json')) {
        problem = (await res.json()) as ProblemDetails;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, problem);
  }

  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('json')) return undefined as T;
  return (await res.json()) as T;
}
