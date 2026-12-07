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

// Review of S2 (R21): the announcer must own its regions. An unrelated element that happens to carry
// role="status" or role="alert" (plan.md T18 gives the builder spinner role="status"; React renders
// its children) is never adopted as a region and never written to. These tests identify the
// announcer's regions by what ensureRegions() returns, so they fix no id or class. Each one loads a
// fresh copy of the module and removes everything it added, so the tests above are unaffected.
describe("announcer leaves unrelated status and alert elements alone (R21)", () => {
  const added = [];

  function freshAnnouncer() {
    let fresh;
    jest.isolateModules(() => {
      fresh = require("./announcer");
    });
    return fresh;
  }

  // Synthetic stand-ins for React-rendered elements: a loading spinner and an error banner, placed
  // first in the body so they precede any announcer region in document order.
  function foreignElements() {
    const root = document.createElement("div");
    root.id = "foreign-root";
    root.innerHTML =
      '<div class="loader" role="status"><span class="loader__label">Loading assignment…</span></div>' +
      '<div class="banner" role="alert"><p class="banner__text">Could not load the course list.</p></div>';
    document.body.insertBefore(root, document.body.firstChild);
    added.push(root);
    const spinner = root.querySelector(".loader");
    const banner = root.querySelector(".banner");
    return {
      spinner,
      spinnerChild: spinner.firstChild,
      spinnerHTML: spinner.innerHTML,
      banner,
      bannerChild: banner.firstChild,
      bannerHTML: banner.innerHTML,
    };
  }

  function expectUntouched(f) {
    expect(f.spinner.innerHTML).toBe(f.spinnerHTML);
    expect(f.spinner.firstChild).toBe(f.spinnerChild);
    expect(f.banner.innerHTML).toBe(f.bannerHTML);
    expect(f.banner.firstChild).toBe(f.bannerChild);
  }

  // Every element with the role except the foreign ones: the announcer's own regions.
  const ownOfRole = (role, f) =>
    Array.from(document.querySelectorAll(`[role="${role}"]`)).filter(
      (el) => el !== f.spinner && el !== f.banner
    );

  beforeEach(() => {
    // Start with no announcer regions in the page (the tests above leave theirs in the body).
    if (typeof announcer.ensureRegions === "function") {
      const { status, alert } = announcer.ensureRegions();
      added.push(status, alert);
    }
    added.splice(0).forEach((el) => el && el.remove());
  });

  afterEach(() => {
    added.splice(0).forEach((el) => el && el.remove());
  });

  test("with a foreign role=status spinner and role=alert banner already in the page, ensureRegions() creates its own region of each kind", async () => {
    const f = foreignElements();
    const { ensureRegions, announce } = freshAnnouncer();

    const regions = ensureRegions();
    added.push(regions.status, regions.alert);
    expect(regions.status).not.toBe(f.spinner);
    expect(regions.alert).not.toBe(f.banner);
    expect(regions.status.getAttribute("role")).toBe("status");
    expect(regions.alert.getAttribute("role")).toBe("alert");
    expect(f.spinner.contains(regions.status)).toBe(false);
    expect(f.banner.contains(regions.alert)).toBe(false);

    announce("Word info for Hund");
    announce("Translation unavailable", { assertive: true });
    await settle();

    expect(text(regions.status)).toBe("Word info for Hund");
    expect(text(regions.alert)).toBe("Translation unavailable");
    expectUntouched(f);
  });

  test("a foreign role=status or role=alert element added after the regions exist is not adopted or overwritten", async () => {
    const { ensureRegions, announce } = freshAnnouncer();
    const first = ensureRegions();
    added.push(first.status, first.alert);

    const f = foreignElements();
    const again = ensureRegions();
    expect(again.status).toBe(first.status);
    expect(again.alert).toBe(first.alert);

    announce("Copied to clipboard");
    announce("Copy failed", { assertive: true });
    await settle();

    expect(text(first.status)).toBe("Copied to clipboard");
    expect(text(first.alert)).toBe("Copy failed");
    expectUntouched(f);
  });

  test("ensureRegions() twice beside foreign elements still leaves exactly one announcer region of each kind", async () => {
    const f = foreignElements();
    const { ensureRegions, announce } = freshAnnouncer();

    const a = ensureRegions();
    const b = ensureRegions();
    added.push(a.status, a.alert, b.status, b.alert);
    expect(b.status).toBe(a.status);
    expect(b.alert).toBe(a.alert);
    expect(ownOfRole("status", f)).toEqual([a.status]);
    expect(ownOfRole("alert", f)).toEqual([a.alert]);

    announce("3 example sentences ready");
    announce("Example sentences unavailable", { assertive: true });
    await settle();
    expect(ownOfRole("status", f)).toEqual([a.status]);
    expect(ownOfRole("alert", f)).toEqual([a.alert]);
    expectUntouched(f);
  });
});
