// Tests for T3 of docs/specs/title-ii-ada/plan.md: the student announcer (R21; design.md
// "Announcer"). Written from the spec, before the module. `announce(text, { assertive })` writes to
// one of two persistent, visually hidden live regions (role="status" and role="alert"); it clears,
// then sets the text on the next frame, so the same message twice is still announced. It works
// through the DOM only and never moves focus. `ensureRegions()` creates the regions once per app.
//
// These wait on real timers (WAIT ms), so they hold whether the module defers with
// requestAnimationFrame or setTimeout. Messages are synthetic, in the design's own wording.

// The module doesn't exist until T3's implementation lands. Requiring it this way lets the suite
// run and fail on its assertions instead of on a missing import; any other load error is rethrown.
let announcer = {};
try {
  announcer = require("./announcer");
} catch (e) {
  if (e.code !== "MODULE_NOT_FOUND" || !String(e.message).includes("./announcer")) throw e;
}

const WAIT = 50;
const settle = () => new Promise((resolve) => setTimeout(resolve, WAIT));

function api() {
  expect(typeof announcer.announce).toBe("function");
  expect(typeof announcer.ensureRegions).toBe("function");
  return announcer;
}

const statusRegions = () => document.querySelectorAll('[role="status"]');
const alertRegions = () => document.querySelectorAll('[role="alert"]');
const text = (el) => (el.textContent || "").trim();

function onlyRegions() {
  expect(statusRegions()).toHaveLength(1);
  expect(alertRegions()).toHaveLength(1);
  return { status: statusRegions()[0], alert: alertRegions()[0] };
}

describe("announcer (R21)", () => {
  beforeEach(() => {
    if (typeof announcer.ensureRegions === "function") announcer.ensureRegions();
  });

  test("the module exports announce and ensureRegions", () => {
    api();
  });

  test("announce(text) ends with the text in the role=status region, not the alert region", async () => {
    const { announce } = api();
    announce("Word info for Hund");
    await settle();
    const { status, alert } = onlyRegions();
    expect(text(status)).toBe("Word info for Hund");
    expect(text(alert)).not.toBe("Word info for Hund");
  });

  test("announce(text, { assertive: true }) ends with the text in the role=alert region, not the status region", async () => {
    const { announce } = api();
    announce("Translation unavailable", { assertive: true });
    await settle();
    const { status, alert } = onlyRegions();
    expect(text(alert)).toBe("Translation unavailable");
    expect(text(status)).not.toBe("Translation unavailable");
  });

  test("the same text twice is cleared in between, so the region changes again", async () => {
    const { announce } = api();
    announce("Copied to clipboard");
    await settle();
    const { status } = onlyRegions();
    expect(text(status)).toBe("Copied to clipboard");

    const seen = [];
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += records.length;
      seen.push(text(status));
    });
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    announce("Copied to clipboard");
    await settle();
    observer.disconnect();

    expect(mutations).toBeGreaterThan(0);
    // The region was empty at some point after the second call, and holds the text again at the end.
    expect(seen).toContain("");
    expect(seen.lastIndexOf("")).toBeLessThan(seen.length - 1);
    expect(text(status)).toBe("Copied to clipboard");
  });

  test("neither kind of announcement moves document.activeElement", async () => {
    const { announce } = api();
    const button = document.createElement("button");
    button.textContent = "Copy";
    document.body.appendChild(button);
    button.focus();
    expect(document.activeElement).toBe(button);

    announce("Exported gc-export-201.json");
    await settle();
    expect(document.activeElement).toBe(button);

    announce("Copy failed", { assertive: true });
    await settle();
    expect(document.activeElement).toBe(button);

    button.remove();
  });

  test("ensureRegions() twice, then announcements, leaves exactly one region of each kind", async () => {
    const { announce, ensureRegions } = api();
    ensureRegions();
    ensureRegions();
    onlyRegions();
    announce("3 example sentences ready");
    announce("Example sentences unavailable", { assertive: true });
    await settle();
    onlyRegions();
  });
});
