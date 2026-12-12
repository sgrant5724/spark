/**
 * The test copy of Publisher (2026-12-12, the owner's "Yes, set it up"): a second install, on its own
 * database, where a change can be pressed end to end before it reaches production. `PUBLISHER_TEST_COPY`
 * in its environment makes an install the test copy; production never sets it, so none of this runs there.
 *
 * What it changes, and nothing else:
 *  - nothing leaves it: a send to Zernio, a write to a WordPress site, a YouTube upload and every email are
 *    refused at the one function each goes through, even if somebody pastes a real key there;
 *  - every page says it's the test copy, the tab title too, and search engines are told to stay out;
 *  - the seed writes the made-up company (`prisma/seed-test-copy.ts`).
 *
 * ⚠ A refusal is an error with its reason, never a pretend success: a post "sent" here would teach the
 * person checking that the send works. No imports: `next.config` and the seed may read this file.
 */

/** Any value but empty, 0, false, no or off counts: a mistyped "yes please" must not open the doors. */
export function isTestCopy(value: string | undefined = process.env.PUBLISHER_TEST_COPY): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v !== "" && !["0", "false", "no", "off"].includes(v);
}

export class TestCopyRefusal extends Error {
  constructor(what: string) {
    super(`This is the test copy of Publisher, so ${what}.`);
    this.name = "TestCopyRefusal";
  }
}

/** Throws on the test copy. `what` finishes "This is the test copy of Publisher, so …". */
export function refuseOnTestCopy(what: string): void {
  if (isTestCopy()) throw new TestCopyRefusal(what);
}

/** Whether a request with this method changes anything at the other end. */
export function writes(method: string | undefined): boolean {
  return !["GET", "HEAD"].includes((method ?? "GET").toUpperCase());
}

/** The band on every page, and the tab title's prefix. */
export const TEST_COPY_BAND = "Made-up data. Nothing here is posted, published, uploaded or emailed.";
export const TEST_COPY_TITLE = "TEST COPY";
