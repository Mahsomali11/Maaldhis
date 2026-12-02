function readXsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('XSRF-TOKEN='))
    ?.split('=')[1];
  return match ? decodeURIComponent(match) : '';
}

function readMetaCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

export async function adminFetch<T = any>(
  url: string,
  options: { method?: string; body?: any } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const buildHeaders = (skipStaleMeta = false): Record<string, string> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      const xsrf = readXsrfToken();
      const metaToken = skipStaleMeta ? '' : readMetaCsrfToken();
      if (xsrf) {
        headers['X-XSRF-TOKEN'] = xsrf;
      } else if (metaToken) {
        headers['X-CSRF-TOKEN'] = metaToken;
      }
    }
    return headers;
  };

  const exec = (skipStaleMeta = false) =>
    fetch(url, {
      method,
      credentials: 'same-origin',
      headers: buildHeaders(skipStaleMeta),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  let res = await exec(false);
  if (res.status === 419) {
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'same-origin' });
    } catch {
      // ignore
    }
    res = await exec(true);
  }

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

