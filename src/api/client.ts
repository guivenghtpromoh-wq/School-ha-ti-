// Central API client with HttpOnly session cookies, CSRF protection and type safety.
// Session tokens are NEVER stored in localStorage.

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return parts.pop()?.split(';').shift() || null;
  }
  return null;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Double-submit CSRF protection header
  const csrfToken = getCookie('sh_csrf');
  if (csrfToken && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(`/api${endpoint}`, {
    ...options,
    headers,
    credentials: 'include', // Strictly maintains HttpOnly session cookie
  });

  if (!response.ok) {
    let errorMsg = 'Une erreur est survenue.';
    try {
      const data = await response.json();
      errorMsg = data.error || errorMsg;
    } catch {
      // Non-json response
    }
    throw new Error(errorMsg);
  }

  return response.json();
}
