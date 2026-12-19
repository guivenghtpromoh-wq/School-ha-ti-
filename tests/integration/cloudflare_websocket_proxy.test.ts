import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/ws/signaling';

describe('Cloudflare Pages WebSocket signaling proxy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('fails closed when BACKEND_ORIGIN is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling', {
        headers: { Upgrade: 'websocket' },
      }),
      env: {},
    });

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects insecure backend origins', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling', {
        headers: { Upgrade: 'websocket' },
      }),
      env: { BACKEND_ORIGIN: 'http://school-haiti-api-production.up.railway.app' },
    });

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a WebSocket GET handshake', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling', {
        method: 'POST',
        headers: { Upgrade: 'websocket' },
      }),
      env: { BACKEND_ORIGIN: 'https://school-haiti-api-production.up.railway.app' },
    });

    expect(response.status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects requests without a browser Origin before contacting Railway', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling', {
        headers: { Upgrade: 'websocket' },
      }),
      env: { BACKEND_ORIGIN: 'https://school-haiti-api-production.up.railway.app' },
    });

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects requests without the HttpOnly session cookie', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling', {
        headers: {
          Upgrade: 'websocket',
          Origin: 'https://school-haiti-git.pages.dev',
        },
      }),
      env: { BACKEND_ORIGIN: 'https://school-haiti-api-production.up.railway.app' },
    });

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards only the session cookie, the browser Origin and the query to Railway', async () => {
    const upstream = new Response('not upgraded', { status: 426 });
    const fetchMock = vi.fn().mockResolvedValue(upstream);
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: new Request('https://school-haiti-git.pages.dev/ws/signaling?room=class-42', {
        headers: {
          Upgrade: 'websocket',
          Connection: 'Upgrade',
          Origin: 'https://school-haiti-git.pages.dev',
          Cookie: 'analytics=ignored; sh_session=opaque-session-token; other=ignored',
        },
      }),
      env: { BACKEND_ORIGIN: 'https://school-haiti-api-production.up.railway.app/' },
    });

    expect(response.status).toBe(426);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const upstreamRequest = fetchMock.mock.calls[0][0] as Request;
    expect(upstreamRequest.url).toBe('https://school-haiti-api-production.up.railway.app/ws/signaling?room=class-42');
    expect(upstreamRequest.headers.get('origin')).toBe('https://school-haiti-git.pages.dev');
    expect(upstreamRequest.headers.get('cookie')).toBe('sh_session=opaque-session-token');
    expect(upstreamRequest.headers.get('upgrade')).toBe('websocket');
    expect(upstreamRequest.headers.get('sec-websocket-key')).toBeNull();
    expect(upstreamRequest.headers.get('x-forwarded-host')).toBe('school-haiti-git.pages.dev');
  });
});
