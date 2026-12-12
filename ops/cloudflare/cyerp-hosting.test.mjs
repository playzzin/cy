import assert from "node:assert/strict";
import test from "node:test";
import worker from "./cyerp-hosting.mjs";

const site = "https://cyerp.co.kr";
const hosting = "https://cyee-9c1e4.web.app";
const serve = (url, options) => worker.fetch(new Request(url, options));

test("HTTP and www keep the path and query on the canonical HTTPS site", async () => {
  for (const origin of ["http://cyerp.co.kr", "https://www.cyerp.co.kr"]) {
    const response = await serve(origin + "/dashboard?team=1");
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("Location"), site + "/dashboard?team=1");
  }
});

test("menu, static and OAuth requests stay on the fixed Firebase origin", async t => {
  const upstream = t.mock.method(globalThis, "fetch", async () => new Response("ok"));
  for (const path of ["/dashboard", "/static/main.js", "/__/auth/handler?state=test%2F1", "//example.org/path"]) {
    const response = await serve(site + path);
    const [request, options] = upstream.mock.calls.at(-1).arguments;
    assert.equal(request.url, hosting + path);
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "manual");
    assert.equal(await response.text(), "ok");
  }
});

test("server redirects stay on the ERP domain and external sign-in stays external", async t => {
  for (const [target, expected] of [
    [hosting + "/dashboard?team=1#top", site + "/dashboard?team=1#top"],
    ["/login", site + "/login"],
    ["https://accounts.google.com/", "https://accounts.google.com/"],
  ]) {
    const upstream = t.mock.method(globalThis, "fetch", async () =>
      new Response(null, { status: 302, headers: { Location: target } }));
    const response = await serve(site + "/login");
    assert.equal(response.headers.get("Location"), expected);
    upstream.mock.restore();
  }
});

test("API bodies reach Hosting, while preview hosts cannot forward credentials", async t => {
  const upstream = t.mock.method(globalThis, "fetch", async () => new Response("ok"));
  const headers = { Authorization: "Bearer test-only" };
  await serve(site + "/api/getTeamScopedData", { method: "POST", body: "{}", headers });
  const [request] = upstream.mock.calls[0].arguments;
  assert.equal(request.method, "POST");
  assert.equal(request.headers.get("Authorization"), headers.Authorization);
  assert.equal(await request.text(), "{}");
  assert.equal((await serve("https://preview.example/dashboard", { headers })).status, 404);
  await serve("https://preview.example/release.json", { headers });
  assert.equal(upstream.mock.callCount(), 2);
  const [url, options] = upstream.mock.calls[1].arguments;
  assert.equal(url, hosting + "/release.json");
  assert.equal(options.headers, undefined);
});
