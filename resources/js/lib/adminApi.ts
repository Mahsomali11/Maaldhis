function readXsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('XSRF-TOKEN='))
    ?.split('=')[1];
  return match ? decodeURIComponent(match) : '';
}

export async function adminFetch<T = any>(
  url: string,
  options: { method?: string; body?: any } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    const xsrf = readXsrfToken();
    if (xsrf) {
      headers['X-XSRF-TOKEN'] = xsrf;
    }
  }

  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const firstValidationErr = payload?.errors
      ? Object.values(payload.errors).flat().find(Boolean)
      : null;
    const message = String(firstValidationErr || payload?.message || payload?.error || `Request failed (${res.status})`);
    throw new Error(message);
  }

  return payload as T;
}

