type PagesEnv = { BACKEND_ORIGIN?: string };

export const onRequest = async (context: {
  request: Request;
  env: PagesEnv;
}): Promise<Response> => {
  const backendOrigin = context.env.BACKEND_ORIGIN?.trim().replace(/\/+$/, "");
  if (!backendOrigin) {
    return Response.json(
      { error: "Le serveur SCHOOL HAÏT n'est pas encore raccordé." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const incoming = new URL(context.request.url);
  const destination = new URL(
    `${incoming.pathname}${incoming.search}`,
    `${backendOrigin}/`
  );

  const headers = new Headers(context.request.headers);
  headers.delete("host");
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.slice(0, -1));

  const upstreamRequest = new Request(destination, context.request);
  headers.forEach((value, key) => upstreamRequest.headers.set(key, value));

  const upstreamResponse = await fetch(upstreamRequest, { redirect: "manual" });
  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.set("Cache-Control", "no-store");

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
};
