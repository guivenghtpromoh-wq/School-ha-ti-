type PagesEnv = { BACKEND_ORIGIN?: string };

type PagesContext = {
  request: Request;
  env: PagesEnv;
};

const jsonError = (message: string, status: number): Response =>
  Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request, env } = context;

  if (request.method !== 'GET') {
    return jsonError('Méthode non autorisée.', 405);
  }

  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return jsonError('Une mise à niveau WebSocket est requise.', 426);
  }

  const configuredOrigin = env.BACKEND_ORIGIN?.trim();
  if (!configuredOrigin) {
    return jsonError('Le serveur SCHOOL HAÏT n\'est pas encore raccordé.', 503);
  }

  let backend: URL;
  try {
    backend = new URL(configuredOrigin);
  } catch {
    return jsonError('La configuration du serveur temps réel est invalide.', 503);
  }

  if (backend.protocol !== 'https:' || backend.username || backend.password) {
    return jsonError('La configuration du serveur temps réel doit utiliser HTTPS.', 503);
  }

  backend.pathname = '/ws/signaling';
  backend.search = new URL(request.url).search;
  backend.hash = '';

  const origin = request.headers.get('origin');
  if (!origin) {
    return jsonError('L’origine du navigateur est obligatoire.', 403);
  }

  const sessionCookie = (request.headers.get('cookie') || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('sh_session='));
  if (!sessionCookie) {
    return jsonError('Une session authentifiée est obligatoire.', 401);
  }

  const headers = new Headers({
    Upgrade: 'websocket',
    Origin: origin,
    Cookie: sessionCookie,
    'x-forwarded-host': new URL(request.url).host,
    'x-forwarded-proto': 'https',
  });

  // Cloudflare's outbound WebSocket fetch creates the handshake key/version
  // itself. Only forward the browser Origin and the HttpOnly sh_session cookie.
  const upstreamRequest = new Request(backend.toString(), {
    method: 'GET',
    headers,
    redirect: 'manual',
  });

  try {
    const upstreamResponse = await fetch(upstreamRequest);

    if (upstreamResponse.status === 101) {
      return upstreamResponse;
    }

    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set('Cache-Control', 'no-store');
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch {
    return jsonError('Le serveur de signalisation est temporairement indisponible.', 502);
  }
};
