// Nothing leaves the test copy of Publisher (src/lib/test-copy.ts, docs/TEST-COPY.md), and production is unchanged.
//
//   npx tsx scripts/test-copy-eval.mts        (npm run eval:test-copy)
//
// Calls the app's real senders — WordPress, YouTube, Zernio, the mail service, SMTP — with made-up keys while
// `fetch` is replaced by a recorder, once with PUBLISHER_TEST_COPY set and once without. On the test copy no write
// may reach the recorder; off it, each must. Needs no database and reaches no network. Exit 1 on any failure.

process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:9/none?connect_timeout=1";
process.env.ZERNIO_API_KEY = "sk_" + "0".repeat(64);
process.env.UNIPILE_DSN = "mail.example.test:1";
process.env.UNIPILE_API_KEY = "made-up";
delete process.env.SMTP_HOST;

const sent: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push(`${(init?.method ?? "GET").toUpperCase()} ${String(input)}`);
  return new Response(JSON.stringify({ id: 1, link: "https://x.test/1", source_url: "https://x.test/i.png", post: { _id: "p", platforms: [] } }), {
    status: 200, headers: { "content-type": "application/json", location: "https://upload.example.test/session" },
  });
}) as typeof fetch;
const quiet = (fn: () => Promise<unknown>) => {
  const { log, warn, error } = console;
  console.log = console.warn = console.error = () => {};
  return fn().finally(() => Object.assign(console, { log, warn, error }));
};

const T = await import("../src/lib/test-copy");
const wp = await import("../src/lib/wordpress");
const yt = await import("../src/lib/youtube/upload");
const zernio = await import("../src/lib/zernio");
const unipile = await import("../src/lib/unipile");
const email = await import("../src/lib/email");
const push = await import("./push.mjs");

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) pass++;
  else {
    fail++;
    console.log(`✗ ${name}${got === undefined ? "" : ` — ${JSON.stringify(got)}`}`);
  }
}

// ── The switch ──────────────────────────────────────────────────────────────
for (const v of ["1", "true", "yes", " 1 ", "TRUE", "on", "yse"]) check(`"${v}" is the test copy`, T.isTestCopy(v));
for (const v of [undefined, "", "  ", "0", "false", "No", "off"]) check(`${JSON.stringify(v)} is not`, !T.isTestCopy(v));
check("reading changes nothing", !T.writes(undefined) && !T.writes("get") && !T.writes("HEAD"));
check("everything else does", ["POST", "put", "PATCH", "DELETE"].every((m) => T.writes(m)));

// ── Every sender, on the test copy and off it ───────────────────────────────
const creds = { baseUrl: "https://www.example-agency.test", username: "u", appPassword: "p" };
const post = { title: "t", content: "c", status: "publish" as const };
const meta = { title: "t", description: "d", tags: [], categoryId: "22", privacy: "private", publishAt: null, madeForKids: false } as unknown as Parameters<typeof yt.beginYoutubeUpload>[1];
const bytes = new Uint8Array([1, 2, 3]);
const senders: [string, () => Promise<unknown>][] = [
  ["WordPress: a new post", () => wp.wpCreatePost(creds, post)],
  ["WordPress: an update", () => wp.wpUpdatePost(creds, 1, post as never)],
  ["WordPress: the SEO fields", () => wp.wpUpdatePostMeta(creds, 1, { a: "b" })],
  ["WordPress: a status change", () => wp.wpSetPostStatus(creds, 1, "publish")],
  ["YouTube: start an upload", () => yt.beginYoutubeUpload("token", meta, 3, "video/mp4")],
  ["YouTube: a piece", () => yt.sendYoutubePiece("https://upload.example.test/session", "token", 0, bytes, 3)],
  ["YouTube: a thumbnail", () => yt.setYoutubeThumbnail("token", "v", bytes, "image/png")],
  ["Zernio: a post", () => zernio.createZernioPost({ content: "c", platforms: [], publishNow: true, requestId: "r" } as never)],
  ["Zernio: a reply", () => zernio.zernioSend("/inbox/x/reply", { text: "t" })],
  ["Zernio: a delete", () => zernio.zernioDelete("/posts/x")],
  ["Zernio: a picture", () => zernio.uploadZernioMedia({ bytes, filename: "a.png", contentType: "image/png" })],
  ["Mail service: an email", () => unipile.sendEmailViaUnipile({ accountId: "a", to: [{ identifier: "x@example.test" }], subject: "s", html: "h" })],
];
for (const [name, send] of senders) {
  process.env.PUBLISHER_TEST_COPY = "1";
  sent.length = 0;
  let said = "";
  await quiet(() => send().then((r) => { said = JSON.stringify(r); }, (e: Error) => { said = e.message; }));
  check(`${name} never leaves the test copy`, sent.filter((s) => !s.startsWith("GET ")).length === 0, sent);
  check(`${name}: says it's the test copy`, /test copy of Publisher/.test(said), said);
  delete process.env.PUBLISHER_TEST_COPY;
  sent.length = 0;
  await quiet(() => send().catch(() => undefined));
  check(`${name} goes out as before everywhere else`, sent.some((s) => !s.startsWith("GET ")), sent);
}

process.env.PUBLISHER_TEST_COPY = "1";
sent.length = 0;
const mail = (await quiet(async () => check("an email is only pretend, and marked so", (await email.emailFor("w").send({ to: "x@example.test", subject: "s", html: "h" })).mocked === true)));
void mail;
check("…and reached nothing", sent.length === 0, sent);
const smtp = await email.sendTestEmail({ host: "127.0.0.1", port: 9, secure: false, user: "", pass: "", fromName: "", fromEmail: "a@example.test", to: "x@example.test" });
check("the SMTP test says why it sent nothing", !smtp.ok && /test copy/.test(smtp.error), smtp);
sent.length = 0;
await quiet(() => zernio.listZernioProfiles().catch(() => undefined));
check("reading from Zernio still works there", sent.length === 1 && sent[0].startsWith("GET "), sent);

// ── The push tool never takes one install's deploy for the other's ──────────
check("production's label is production's", !push.isTestContext("resilient-integrity - @spark/web"));
check("any other label is the test copy's", push.isTestContext("publisher-test - spark") && push.isTestContext("lucky-harbour - spark"));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
