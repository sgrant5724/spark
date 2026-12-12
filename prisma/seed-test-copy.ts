// The made-up company on the test copy of Publisher (lib/test-copy.ts). Called by seed.ts on every boot of
// an install with PUBLISHER_TEST_COPY set, and nowhere else. Everything in it is invented: no customer,
// no real person, and every address ends in .test, which can never be a real site or mailbox.
//
// Written ONCE (the marker setting below), so what somebody changes on the test copy survives a deploy.
// Each boot still checks that the sample clips' files exist and makes them again if the disk was replaced.
// To start over, empty the database: the next boot writes it all afresh.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { db, baseDb } from "@/lib/db";
import { encryptSecret } from "@/lib/blog-crypto";
import { storage } from "@/lib/storage";
import { keyFromStoredUrl } from "@/lib/youtube/upload";
import { isTestCopy } from "@/lib/test-copy";

const WS = "demo-workspace"; // made by seed.ts, with the admin in it
const NAME = "Example Agency (test)";
const MARKER = "test_copy:seeded";
const SITE = "https://www.example-agency.test";
const DAY = 86_400_000;

const CLIPS = {
  short: { name: "sample-short.mp4", size: "720x1280", seconds: 4, colour: "0x6D28D9" },
  board: { name: "sample-board.mp4", size: "720x1280", seconds: 8, colour: "0x0F766E" },
  wide: { name: "sample-wide.mp4", size: "1280x720", seconds: 4, colour: "0xB45309" },
} as const;

async function ffmpegPath(): Promise<string> {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const mod = (await import("ffmpeg-static").catch(() => null)) as { default?: unknown } | null;
  return typeof mod?.default === "string" ? mod.default : "ffmpeg";
}

/** A real, small MP4 (a moving test pattern over a plain colour), so Media, players and measuring all work on it. */
async function makeClip(c: (typeof CLIPS)[keyof typeof CLIPS]): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mys-sample-"));
  const out = path.join(dir, c.name);
  try {
    const bin = await ffmpegPath();
    await new Promise<void>((resolve, reject) => {
      execFile(bin, [
        "-y", "-f", "lavfi", "-i", `color=c=${c.colour}:s=${c.size}:d=${c.seconds}:r=24`,
        "-f", "lavfi", "-i", `testsrc=s=320x320:d=${c.seconds}:r=24`,
        "-filter_complex", "[0][1]overlay=(W-w)/2:(H-h)/2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out,
      ], { timeout: 60_000 }, (err, _o, stderr) => (err ? reject(new Error(String(stderr || err.message).slice(-300))) : resolve()));
    });
    return (await storage.put(c.name, await fs.readFile(out), "video/mp4", WS)).url;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const p = (...lines: string[]) => lines.map((l) => `<p>${l}</p>`).join("\n");
const ARTICLE = [
  p("Most small teams don't have a content problem. They have a planning problem: the ideas are there, and nobody knows which one goes out on Tuesday."),
  "<h2>Start with one question</h2>",
  p("Pick the question your customers ask most often. Answer it in plain words, once, properly. That answer becomes an article, three posts and a short video.", "Write the answer before you write the headline. If the answer takes one sentence, it's a post. If it needs steps, it's an article."),
  "<h2>Give every week the same shape</h2>",
  p("A week that always looks the same needs no meeting. One article, two posts, one clip. When something urgent comes up, it takes a slot instead of adding one."),
  "<h2>Look back once a month</h2>",
  p("Read what people searched for, what they clicked and what they ignored. Keep what worked. Retire what didn't."),
].join("\n");

async function writeCompany() {
  const now = Date.now();
  const at = (days: number) => new Date(now + days * DAY);
  const admin = await db.membership.findFirst({ where: { workspaceId: WS, role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { userId: true } });
  await db.workspace.update({ where: { id: WS }, data: { name: NAME } });

  // An editor and a viewer, to see each page as they do. Same password as the admin's (SEED_ADMIN_PASSWORD).
  const passwordHash = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD ?? "meyousocial-dev", 10);
  const people: Record<string, string> = {};
  for (const [email, name, role] of [["editor@publisher.test", "Test Editor", "EDITOR"], ["viewer@publisher.test", "Test Viewer", "VIEWER"]] as const) {
    const u = await db.user.upsert({ where: { email }, update: {}, create: { email, name, passwordHash } });
    await db.membership.upsert({ where: { userId_workspaceId: { userId: u.id, workspaceId: WS } }, update: {}, create: { userId: u.id, workspaceId: WS, role } });
    people[role] = u.id;
  }
  // A second company for the admin, so switching between two can be checked.
  if (admin) {
    const second = await db.workspace.upsert({ where: { id: "test-second-company" }, update: {}, create: { id: "test-second-company", name: "Second Company (test)", defaultModel: "claude-sonnet" } });
    await db.membership.upsert({ where: { userId_workspaceId: { userId: admin.userId, workspaceId: second.id } }, update: {}, create: { userId: admin.userId, workspaceId: second.id, role: "ADMIN" } });
  }

  const topics: string[] = [];
  for (const [name, keywords] of [["Planning content", ["content calendar", "content plan"]], ["Small-team marketing", ["marketing for small teams"]], ["Video that sells", ["short video", "reels"]]] as const) {
    topics.push((await db.topic.create({ data: { workspaceId: WS, name, keywords: JSON.stringify(keywords) } })).id);
  }

  // Accounts that exist only here: their ids are invented, and the test copy refuses every send anyway.
  const account: Record<string, string> = {};
  for (const [i, platform] of ["facebook", "instagram", "linkedin", "twitter"].entries()) {
    account[platform] = `7e57${String(i).padStart(20, "0")}`;
    await db.zernioAccount.create({ data: { workspaceId: WS, accountId: account[platform], platform, username: "exampleagency", displayName: "Example Agency" } });
  }
  for (const weekday of [1, 2, 3, 4, 5]) await db.postingSlot.create({ data: { workspaceId: WS, weekday, minute: 540 } });

  const post = async (text: string, networks: string[], data: Record<string, unknown> = {}, leg: Record<string, unknown> = {}) => {
    const row = await db.socialPost.create({ data: { workspaceId: WS, text, topicId: topics[0], createdById: people.EDITOR, ...data } });
    for (const provider of networks) await db.socialPostTarget.create({ data: { postId: row.id, provider, accountId: account[provider], accountName: "Example Agency", ...leg } });
    return row;
  };
  const queued = [
    "Most brands don't have a content problem, they have a consistency problem. One useful post a week beats ten and silence.",
    "A clear page beats a clever one: say what you do in the first line, then show it.",
    "Five questions to ask before you redesign your website, and the one most teams skip.",
    "Small teams, big reach: pick two networks and do them well.",
  ];
  for (const [i, text] of queued.entries()) await post(text, i % 2 ? ["linkedin", "facebook"] : ["twitter", "linkedin"], { status: "scheduled", scheduledAt: at(7 + i * 2) });
  await post("A draft that waits for a picture.", ["instagram"], { status: "draft" });
  await post("A draft you can finish: what would you tell a new customer on day one?", ["linkedin", "facebook"], { status: "draft" });
  const held = await post("Held for approval: our plan for next quarter, in three lines.", ["linkedin"], { status: "draft", approval: "pending", scheduledAt: at(5), timeChosen: true });
  await db.socialPostComment.create({ data: { postId: held.id, authorId: people.EDITOR, body: "Is the second line right about dates?" } });
  for (const [i, text] of ["Thank you to everyone who came to the open house.", "Our guide to planning next year's content is out.", "Three things we learned this month."].entries()) {
    const sent = at(-(i + 1) * 3);
    await post(text, ["linkedin", "facebook"], { status: "posted", publishedAt: sent, scheduledAt: sent }, { status: "posted", postedAt: sent });
  }
  await post("A post whose send failed, to see how that looks.", ["facebook"], { status: "failed", scheduledAt: at(-2) }, { status: "failed", error: "The network refused the picture (made up for the test copy)." });
  await post("Before you write another post, answer one question: who exactly is it for?", ["linkedin"], { status: "posted", publishedAt: at(-45), scheduledAt: at(-45), evergreen: true, recycleEveryDays: 35 }, { status: "posted", postedAt: at(-45) });

  // A website that can't exist, so publishing gets as far as the refusal and no further.
  await db.wordPressConnection.create({ data: { workspaceId: WS, baseUrl: SITE, username: "publisher-test", encAppPassword: JSON.stringify(encryptSecret("not a real password")), seoPlugin: "yoast" } });
  const article = (title: string, status: string, data: Record<string, unknown> = {}) =>
    db.blogPost.create({ data: { workspaceId: WS, title, status, body: ARTICLE, topicId: topics[0], focusKeyword: "content plan", metaTitle: title.slice(0, 60), metaDescription: "A plain way for a small team to plan a month of content: one question, one shape for the week, one look back.", createdById: people.EDITOR, ...data } });
  await article("A Content Plan a Small Team Can Keep", "published", { publishedAt: at(-12), publishedUrl: `${SITE}/content-plan-small-team/`, slug: "content-plan-small-team" });
  await article("How Often Should a Small Team Publish?", "final_approval", { slug: "how-often-publish" });
  await article("Turning One Answer into a Month of Posts", "final_approval", { slug: "one-answer-month-of-posts", scheduledAt: at(6) });
  await article("What to Cut When You Run Out of Time", "drafting", { slug: "what-to-cut" });

  for (const [title, status] of [["The questions customers ask before they buy", "discovered"], ["Why your homepage should answer one thing", "discovered"], ["A year-end checklist for small teams", "approved"]] as const) {
    await db.blogIdea.create({ data: { workspaceId: WS, topicId: topics[1], title, status, angle: "Made up for the test copy." } });
  }
  for (const [hook, status] of [["The one line your bio is missing", "discovered"], ["Three posts you can write from one email", "approved"]] as const) {
    await db.socialIdea.create({ data: { workspaceId: WS, topicId: topics[1], hook, status, angle: "Made up for the test copy." } });
  }
  for (const [phrase, tier] of [["content plan", 1], ["content calendar for small teams", 3], ["how often to post on linkedin", 4]] as const) await db.keyword.create({ data: { workspaceId: WS, phrase, tier } });

  const body = "## Hook\nMost teams post more and get less.\n\n## The fix\nAnswer one real question, three ways, every week.\n\n## Your turn\nPick a question tonight and write it down.";
  const script = await db.script.create({ data: { channelId: "demo-channel", title: "One question, three formats", body, wordCount: 26, durationSeconds: 11, status: "ready" } });
  await db.script.create({ data: { channelId: "demo-channel", title: "Why your first ten seconds decide everything" } });
  await db.contentProject.create({ data: { channelId: "demo-channel", scriptId: script.id, title: "One question, three formats", status: "editing", topicId: topics[2] } });
  await db.contentProject.create({ data: { channelId: "demo-channel", title: "The two-hour content day", status: "idea", topicId: topics[2] } });
}

/** The finished videos: one short, one joined board and one board whose scenes were never joined. */
async function writeVideos() {
  const [short, board, wide] = [await makeClip(CLIPS.short), await makeClip(CLIPS.board), await makeClip(CLIPS.wide)];
  const scenes = (urls: string[]) => JSON.stringify(urls.map((outputUrl, i) => ({ prompt: `Sample scene ${i + 1}`, seconds: 4, text: null, outputUrl, status: "done" })));
  const render = (id: string, title: string, data: Record<string, unknown>) =>
    db.videoRender.upsert({
      where: { id },
      update: data,
      // Dated back, so the samples don't use up the day's render limit (VIDEO_DAILY_RENDER_CAP).
      create: { id, workspaceId: WS, title, prompt: "A made-up scene for the test copy", status: "done", provider: "google", seconds: 4, createdAt: new Date(Date.now() - 3 * DAY), ...data },
    });
  await render("test-render-short", "Sample short: one question, three formats", { scenes: scenes([short]), storedUrl: short });
  await render("test-render-board", "Sample board: the two-hour content day", { scenes: scenes([short, short]), seconds: 8, storedUrl: short, assembledUrl: board, assemblyStatus: "done" });
  await render("test-render-loose", "Sample board: scenes not joined yet", { scenes: scenes([short, short]), seconds: 8, storedUrl: short });
  await render("test-render-wide", "Sample wide clip", { aspect: "16:9", scenes: scenes([wide]), storedUrl: wide });
  const branded = { status: "done", storedUrl: short };
  await db.brandedShort.upsert({ where: { id: "test-branded-short" }, update: branded, create: { id: "test-branded-short", workspaceId: WS, title: "Sample branded short", createdAt: new Date(Date.now() - 3 * DAY), ...branded } });
}

async function videosAreThere(): Promise<boolean> {
  const row = await db.videoRender.findUnique({ where: { id: "test-render-board" }, select: { assembledUrl: true } });
  const key = keyFromStoredUrl(row?.assembledUrl);
  return !!key && (await storage.head(key, 16)) !== null;
}

export async function seedTestCopy(): Promise<string> {
  if (!isTestCopy()) return "not the test copy";
  try {
    const done: string[] = [];
    if (!(await db.setting.findUnique({ where: { key: MARKER } }))) {
      // All or nothing would need one long transaction; instead a half-written company is cleared first.
      await db.socialPost.deleteMany({ where: { workspaceId: WS } });
      for (const table of [db.zernioAccount, db.postingSlot, db.wordPressConnection, db.blogPost, db.blogIdea, db.socialIdea, db.keyword, db.topic] as unknown as { deleteMany(a: object): Promise<unknown> }[]) {
        await table.deleteMany({ where: { workspaceId: WS } });
      }
      await db.contentProject.deleteMany({ where: { channelId: "demo-channel" } });
      await db.script.deleteMany({ where: { channelId: "demo-channel" } });
      await writeCompany();
      await db.setting.create({ data: { key: MARKER, value: new Date().toISOString() } });
      done.push("company written");
    }
    if (!(await videosAreThere())) {
      // A clip that can't be made must not keep the whole copy from starting.
      try {
        await writeVideos();
        done.push("sample clips made");
      } catch (e) {
        done.push(`sample clips NOT made: ${e instanceof Error ? e.message : e}`);
      }
    }
    return done.join(", ") || "already there";
  } finally {
    await baseDb.$disconnect();
  }
}
