import { isTestCopy, TEST_COPY_BAND } from "@/lib/test-copy";

/** Says this is the test copy of Publisher, on every page of it; draws nothing on production. */
export function TestCopyBand({ card = false }: { card?: boolean }) {
  if (!isTestCopy()) return null;
  return (
    <div
      role="status"
      className={"px-4 py-2 text-xs flex items-center gap-x-2 flex-wrap" + (card ? " rounded-lg mb-4" : "")}
      style={{ background: "var(--violet-soft)", color: "var(--violet-on)" }}
      data-test-copy
    >
      <b>Test copy of Publisher.</b>
      <span>{TEST_COPY_BAND}</span>
    </div>
  );
}
