// Tests for T12 of docs/specs/title-ii-ada/plan.md: the admin announcer (R21; design.md
// "Announcer"; plan.md C13). Written from the spec, before the module. It is a drifted copy of the
// student one (apps/student/src/utils/announcer.js), with the same API so T13 can move the regions
// into MainLayout later: `announce(text, { assertive })` writes to one of two visually hidden live
// regions (role="status", polite; role="alert", assertive); it clears, then sets the text on the
// next frame, so the same message twice is still announced; it works through the DOM only and never
// moves focus; `ensureRegions()` returns `{ status, alert }`. Admin-only: the status region is
// `#gc-announcer` (plan.md T13 renders it in the layout). Until then, if `#gc-announcer` is missing,
// the module creates the regions itself, once.
//
// Admin's Alert banner already renders `<div id="alertmsg" role="status">` on most pages
// (components/Alert/index.js), so "never adopt an unrelated role=status element" is a real case here.
//
// These wait on real timers (WAIT ms), so they hold whether the module defers with
// requestAnimationFrame or setTimeout. Messages are synthetic, in the design's own wording.

// The module doesn't exist until T12's implementation lands. Requiring it this way lets the suite
// run and fail on its assertions instead of on a missing import; any other load error is rethrown.
let announcer = {};
try {
  announcer = require("./announcer");
} catch (e) {
  if (e.code !== "MODULE_NOT_FOUND" || !String(e.message).includes("./announcer")) throw e;
}

const WAIT = 50;
const settle = () => new Promise((resolve) => setTimeout(resolve, WAIT));
const text = (el) => ((el && el.textContent) || "").trim();

function api(mod = announcer) {
  expect(typeof mod.announce).toBe("function");
  expect(typeof mod.ensureRegions).toBe("function");
  return mod;
}

// A fresh copy of the module, so module-level caches from earlier tests can't hide a duplicate.
function freshAnnouncer() {
  let fresh = {};
  jest.isolateModules(() => {
    try {
      fresh = require("./announcer");
    } catch (e) {
      if (e.code !== "MODULE_NOT_FOUND" || !String(e.message).includes("./announcer")) throw e;
    }
  });
  return fresh;
}

// Every test starts from an empty body: no regions, no foreign elements.
beforeEach(() => {
  document.body.innerHTML = "";
});

describe("admin announcer (R21)", () => {
  test("the module exports announce and ensureRegions, like the student one", () => {
    api();
  });

  test("announce(text) ends with the text in a role=status, aria-live=polite region, not the alert region", async () => {
    const { announce } = api(freshAnnouncer());
    announce("4 results");
    await settle();
    const status = document.querySelectorAll('[role="status"]');
    const alert = document.querySelectorAll('[role="alert"]');
    expect(status).toHaveLength(1);
    expect(alert).toHaveLength(1);
    expect(text(status[0])).toBe("4 results");
    expect(status[0].getAttribute("aria-live")).toBe("polite");
    expect(text(alert[0])).not.toBe("4 results");
  });

  test("announce(text, { assertive: true }) ends with the text in the role=alert, aria-live=assertive region, not the status region", async () => {
    const { announce } = api(freshAnnouncer());
    announce("Search failed", { assertive: true });
    await settle();
    const status = document.querySelectorAll('[role="status"]');
    const alert = document.querySelectorAll('[role="alert"]');
    expect(status).toHaveLength(1);
    expect(alert).toHaveLength(1);
    expect(text(alert[0])).toBe("Search failed");
    expect(alert[0].getAttribute("aria-live")).toBe("assertive");
    expect(text(status[0])).not.toBe("Search failed");
  });

  test("the same text twice is cleared in between, so the region changes again", async () => {
    const { announce, ensureRegions } = api(freshAnnouncer());
    announce("Moved to position 2 of 6");
    await settle();
    const { status } = ensureRegions();
    expect(text(status)).toBe("Moved to position 2 of 6");

    // Admin's Jest 24 jsdom has no MutationObserver, so the clear is read straight after the call:
    // the region is empty then, and holds the text again once the next frame has run.
    announce("Moved to position 2 of 6");
    expect(text(status)).toBe("");
    await settle();
    expect(text(status)).toBe("Moved to position 2 of 6");
  });

  test("neither kind of announcement moves document.activeElement", async () => {
    const { announce } = api(freshAnnouncer());
    const button = document.createElement("button");
    button.textContent = "Move position 3 up";
    document.body.appendChild(button);
    button.focus();
    expect(document.activeElement).toBe(button);

    announce("Moved to position 2 of 6");
    await settle();
    expect(document.activeElement).toBe(button);

    announce("Search failed", { assertive: true });
    await settle();
    expect(document.activeElement).toBe(button);
  });
});

describe("admin announcer creates its regions once when #gc-announcer is missing (C13)", () => {
  test("with no #gc-announcer in the page, two announce() calls leave exactly one status and one alert region", async () => {
    expect(document.getElementById("gc-announcer")).toBeNull();
    const { announce } = api(freshAnnouncer());

    announce("3 results");
    await settle();
    announce("No results");
    await settle();

    const status = document.querySelectorAll('[role="status"]');
    const alert = document.querySelectorAll('[role="alert"]');
    expect(status).toHaveLength(1);
    expect(alert).toHaveLength(1);
    expect(text(status[0])).toBe("No results");
  });

  test("a second copy of the module (as after a hot reload) finds the regions the first created instead of adding more", async () => {
    const first = api(freshAnnouncer());
    first.announce("3 results");
    await settle();
    const second = api(freshAnnouncer());
    second.announce("No results");
    await settle();

    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(text(document.querySelector('[role="status"]'))).toBe("No results");
  });

  test("ensureRegions() twice returns the same two elements", () => {
    const { ensureRegions } = api(freshAnnouncer());
    const a = ensureRegions();
    const b = ensureRegions();
    expect(a.status).toBeTruthy();
    expect(a.alert).toBeTruthy();
    expect(b.status).toBe(a.status);
    expect(b.alert).toBe(a.alert);
    expect(a.status.getAttribute("role")).toBe("status");
    expect(a.alert.getAttribute("role")).toBe("alert");
  });

  test("when the layout already renders #gc-announcer (role=status), announce() writes there and adds no second status region", async () => {
    // What T13's MainLayout will render (plan.md T13): the persistent polite region, by id.
    const layoutRegion = document.createElement("div");
    layoutRegion.id = "gc-announcer";
    layoutRegion.setAttribute("role", "status");
    layoutRegion.setAttribute("aria-live", "polite");
    document.body.appendChild(layoutRegion);

    const { announce, ensureRegions } = api(freshAnnouncer());
    expect(ensureRegions().status).toBe(layoutRegion);
    announce("Moved to position 2 of 6");
    await settle();

    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(text(layoutRegion)).toBe("Moved to position 2 of 6");
  });
});

// Admin's Alert banner is `<div id="alertmsg" aria-live="polite" role="status">` (components/Alert),
// and T13 keeps the banner. The announcer must own its regions: it never adopts that element (or a
// spinner with role="status") and never writes to it.
describe("admin announcer leaves unrelated status and alert elements alone (R21)", () => {
  function foreignElements() {
    const root = document.createElement("div");
    root.innerHTML =
      '<div id="alertmsg" aria-live="polite" role="status" tabindex="-1"><p></p>' +
      '<div class="alert--success"><div class="alert__message">Success: Course successfully added!</div></div></div>' +
      '<div class="banner" role="alert"><p>Could not load the word list.</p></div>';
    document.body.insertBefore(root, document.body.firstChild);
    const banner = root.querySelector("#alertmsg");
    const errorBanner = root.querySelector(".banner");
    return {
      banner,
      bannerHTML: banner.innerHTML,
      errorBanner,
      errorBannerHTML: errorBanner.innerHTML,
    };
  }

  function expectUntouched(f) {
    expect(f.banner.innerHTML).toBe(f.bannerHTML);
    expect(f.errorBanner.innerHTML).toBe(f.errorBannerHTML);
  }

  test("with the Alert banner already in the page, the announcer uses regions of its own and leaves the banner as it was", async () => {
    const f = foreignElements();
    const { announce, ensureRegions } = api(freshAnnouncer());

    const regions = ensureRegions();
    expect(regions.status).not.toBe(f.banner);
    expect(regions.alert).not.toBe(f.errorBanner);
    expect(f.banner.contains(regions.status)).toBe(false);
    expect(f.errorBanner.contains(regions.alert)).toBe(false);

    announce("5 results");
    announce("Search failed", { assertive: true });
    await settle();

    expect(text(regions.status)).toBe("5 results");
    expect(text(regions.alert)).toBe("Search failed");
    expectUntouched(f);
  });

  test("announcing twice beside the banner still leaves exactly one announcer region of each kind", async () => {
    const f = foreignElements();
    const { announce, ensureRegions } = api(freshAnnouncer());
    announce("5 results");
    await settle();
    announce("No results");
    await settle();
    const regions = ensureRegions();

    const own = (role, foreign) =>
      Array.from(document.querySelectorAll(`[role="${role}"]`)).filter((el) => el !== foreign);
    expect(own("status", f.banner)).toEqual([regions.status]);
    expect(own("alert", f.errorBanner)).toEqual([regions.alert]);
    expect(text(regions.status)).toBe("No results");
    expectUntouched(f);
  });
});
