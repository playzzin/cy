const SITE = "https://cyerp.co.kr";
const HOSTING = "https://cyee-9c1e4.web.app";

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    const path = incoming.pathname + incoming.search;
    const host = incoming.hostname;
    if (host !== "cyerp.co.kr" && host !== "www.cyerp.co.kr") {
      // Only the public release check is available during Worker previews.
      if (request.method !== "GET" || path !== "/release.json") {
        return new Response("Not found", { status: 404 });
      }
      return fetch(HOSTING + "/release.json", { redirect: "manual", cache: "no-store" });
    }
    if (incoming.origin !== SITE) {
      return Response.redirect(SITE + path, 308);
    }

    // Keep path, query, headers and body. Never follow redirects with credentials.
    const upstream = new Request(HOSTING + path, request);
    upstream.headers.delete("host");
    const result = await fetch(upstream, { redirect: "manual", cache: "no-store" });
    const location = result.headers.get("Location");
    if (location === null || result.status < 300 || result.status >= 400) {
      return result;
    }
    const next = new URL(location, upstream.url);
    if (next.origin !== HOSTING) return result;
    const response = new Response(result.body, result);
    response.headers.set("Location", SITE + next.pathname + next.search + next.hash);
    return response;
  }
};
