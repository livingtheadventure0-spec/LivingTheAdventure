// node infra/test-router.mjs - checks web-router.js against every rule in Vercel's vercel.json,
// so nothing that worked on Vercel is lost.
import { readFileSync } from "node:fs";
const here = new URL(".", import.meta.url);
const load = (name) => {
  const code = readFileSync(new URL(name, here), "utf8").replace(/^import cf.*$/m, "");
  if (Buffer.byteLength(readFileSync(new URL(name, here))) > 10240) throw new Error(name + " is over CloudFront's 10 KB");
  return (event) => { let origin = "web"; const out = new Function("cf", code + "; return handler;")({ selectRequestOriginById: (id) => { origin = id; } })(event); return { out, origin }; };
};
const router = load("web-router.js"), respond = load("web-response.js"); load("admin-router.js");
const { routes } = JSON.parse(readFileSync(new URL("../Frontend/myapp/vercel.json", here), "utf8"));
const BACKEND = "https://living-the-adventure.vercel.app";
const files = (p) => /^\/(robots\.txt|favicon\.ico|icons\/icon-192\.png|googledcfb79b4515e3415\.html|push-sw\.js|assets\/app-1\.js)$/.test(p);

// What Vercel did. (It also put "noindex" on 404 pages; search engines never index those, so that is left out.)
function vercel(path, agent) {
  const headers = {};
  for (const r of routes) {
    if (r.handle) { if (files(path)) return { file: path, headers }; continue; }
    const m = path.match(new RegExp("^" + r.src + "$"));
    if (!m || (r.has && !r.has.every((h) => new RegExp("^" + h.value + "$").test(agent)))) continue;
    if (r.continue) { Object.assign(headers, r.headers); continue; }
    const fill = (s) => s.replace(/\$1/g, m[1] ?? "");
    if (r.headers?.Location) return { redirect: fill(r.headers.Location) };
    if (r.dest?.startsWith(BACKEND)) return { api: fill(r.dest.slice(BACKEND.length)) };
    return { page: r.status ?? 200, noindex: !r.status && !!headers["X-Robots-Tag"] };
  }
}
function aws(path, agent, host = "www.livingtheadventure.in", querystring = {}) {  // what CloudFront does
  const request = { uri: path, querystring, headers: { host: { value: host }, "user-agent": { value: agent }, "x-viewer-ip": { value: "6.6.6.6" } } };
  const { out, origin } = router({ request, viewer: { ip: "1.2.3.4" } });
  if (out.statusCode) return { redirect: out.headers.location.value };
  if (out.headers["x-viewer-ip"].value !== "1.2.3.4") throw new Error("a visitor could fake their address");
  if (origin === "api" || out.uri.startsWith("/api/")) return { api: out.uri.slice(4) };
  if (!/^\/(index|private|404)\.html$/.test(out.uri)) return { file: out.uri, headers: {} };
  const res = respond({ request: out, response: { statusCode: 200, headers: {} } }).out;
  return { page: res.statusCode, noindex: !!res.headers["x-robots-tag"] };
}

const words = "devkund kalu-waterfall-trek gorakhgad bhairavgad lingya-ghat-waterfall nanemachi ratangad rajgad-fort kalsubai harishchandragad harihar vasota jivdhan kalavantin korigad rappelling climbing valley-crossing trek fort jungle summit fireflies torna kamalgad pavankhind pawna-camping unknown-place".split(" ");
const paths = ["/", "/sitemap.xml", "/api/events/22", "/api/events/search", "/index.html", "/konkankada.html", "/kokankada-trek.html", "/kokakada.html", "/vajir.html", "/vaziir-x.html", "/lingana.html", "/lingana-climb.html", "/trekpreparations.html", "/thingtocarrys.html", "/rulesandregulations.html", "/swargarohini.html", "/Swargarohini.html", "/Gupt_khal.html", "/gupt_khal.html", "/other.html", "/nope", "/a/b/c", "/blog", "/blog/", "/blog/x/y", "/blog/trek-packing-checklist", "/blogger", "/contact", "/contact/", "/gallery", "/policies/", "/park-development-design", "/trek/launched now!", "/trek/launched%20now%21", "/peek/launched%20now!", "/special_event/launched now%21",
  "/robots.txt", "/favicon.ico", "/icons/icon-192.png", "/googledcfb79b4515e3415.html", "/push-sw.js", "/assets/app-1.js",
  "/development/school-camps", "/development/school-camps/", "/development/A_B", "/development/a/b", "/eventDetails/22", "/eventDetails/22/", "/eventDetails/abc", "/eventDetails", "/rate/tok123", "/rate", "/profile/x", "/auth/x", "/partner/x", "/peak/launch", "/trek/foo", "/trip/upcoming/", "/Treks", "/trips/x/y"];
for (const p of "treks trips adventure-activity peak-expedition development auth signup events event profile partner about contact-us privacy-policy terms-conditions refund-policy help adventure trip trek peak peek special_event best_of_the_year".split(" ")) paths.push("/" + p, "/" + p + "/", `/${p}/upcoming`, `/${p}/launched`);
for (const w of words) paths.push(`/trips/${w}`, `/trips/${w}/`, `/trips/best-${w}-2024`, `/trips/${w}/x`);
const agents = ["Mozilla/5.0 (iPhone) Safari", "Mozilla/5.0 (compatible; Googlebot/2.1)", "WhatsApp/2.23.20", "facebookexternalhit/1.1", ""];
let bad = 0, n = 0;
for (const p of paths) for (const a of agents) {
  n++;
  const { headers: _1, ...was } = vercel(p, a), { headers: _2, ...now } = aws(p, a);
  if (JSON.stringify(was) !== JSON.stringify(now)) { bad++; console.log("DIFFERENT", p, `[${a.slice(0, 25)}]`, was, now); }
}
const eq = (got, want) => { n++; if (got !== want) { bad++; console.log("DIFFERENT", got, want); } };
eq(aws("/treks", "", "livingtheadventure.in", { a: { value: "1" } }).redirect, "https://www.livingtheadventure.in/treks?a=1");
eq(aws("/contact", "", undefined, { utm: { value: "x" } }).redirect, "/contact-us?utm=x");
// Old addresses Google still had as "not found" (added after Vercel).
for (const [from, to] of [["/trips/punebhimashanka", "/trips"], ["/trips/bhandardara-stargazing", "/trips"], ["/Kang.html", "/peak-expedition"], ["/Hanuman_tibba.html", "/peak-expedition"],
  ["/gallery.html", "/about"], ["/adventureevents - 3.html", "/adventure-activity"], ["/adventureevents%20-%203.html", "/adventure-activity"], ["/trekkingtips.html", "/help"], ["/thingtocarrym.html", "/help"], ["/Bandarpunch.html", "/peak-expedition"]])
  for (const a of agents) eq(aws(from, a).redirect, to);
// Tabs added in the admin (after Vercel): people get the website, search engines the page with its text.
for (const p of ["/explore/camping", "/explore/camping/", "/explore/water-park-2/all", "/explore/camping/upcoming"]) {
  eq(aws(p, agents[0]).page, 200);
  eq(aws(p, agents[1]).api, `/seo/tab/${p.split("/")[2]}`);
}
for (const p of ["/explore", "/explore/camping/x", "/explore/a_b", "/explore/camping/all/x"]) eq(aws(p, agents[0]).page, 404);
console.log(`${n} checks, ${bad} different`);
process.exit(bad ? 1 : 0);
