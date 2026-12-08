// Screen-reader announcements through two persistent, visually hidden live regions: role="status"
// (polite) and role="alert" (assertive). DOM-only: no Redux, and it never moves focus. The text is
// cleared first and set on the next frame, so the same message twice is announced twice.
//
// A drifted copy of apps/student/src/utils/announcer.js. The polite region is `#gc-announcer`: the
// layout renders it when it has one (T13), otherwise this module creates it once. Only elements
// this module created, or that id, count: Alert's `#alertmsg` banner and any spinner with
// role="status" or role="alert" are never adopted or written to.
export const STATUS_ID = "gc-announcer";
export const CLASS_NAME = "main__announcer";

// Visually hidden but still read aloud (the admin stylesheet has no such class).
export const HIDDEN = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  padding: "0",
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: "0"
};

function createRegion(role, assertive) {
  const region = document.createElement("div");
  region.className = CLASS_NAME;
  region.setAttribute("role", role);
  region.setAttribute("aria-live", assertive ? "assertive" : "polite");
  region.setAttribute("aria-atomic", "true");
  Object.assign(region.style, HIDDEN);
  document.body.appendChild(region);
  return region;
}

function ensureStatus() {
  let region = document.getElementById(STATUS_ID);
  if (!region) {
    region = createRegion("status", false);
    region.id = STATUS_ID;
  }
  return region;
}

function ensureAlert() {
  return (
    document.querySelector(`.${CLASS_NAME}[role="alert"]`) ||
    createRegion("alert", true)
  );
}

export function ensureRegions() {
  return { status: ensureStatus(), alert: ensureAlert() };
}

const nextFrame = fn =>
  typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame(fn)
    : setTimeout(fn, 16);

export function announce(text, { assertive = false } = {}) {
  const regions = ensureRegions();
  const region = assertive ? regions.alert : regions.status;
  region.textContent = "";
  nextFrame(() => {
    region.textContent = text;
  });
}
