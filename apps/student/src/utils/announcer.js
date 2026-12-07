// Screen-reader announcements through two persistent, visually hidden live regions: role="status"
// (polite) and role="alert" (assertive). DOM-only: no Redux, and it never moves focus. The text is
// cleared first and set on the next frame, so the same message twice is announced twice.
const CLASS_NAME = "main__announcer";

// Only elements this module created (the class marks them) count; a spinner or banner elsewhere
// in the page that happens to carry role="status" or role="alert" is never adopted or written to.
function ensureRegion(role, assertive) {
  let region = document.querySelector(`.${CLASS_NAME}[role="${role}"]`);
  if (!region) {
    region = document.createElement("div");
    region.className = CLASS_NAME;
    region.setAttribute("role", role);
    region.setAttribute("aria-live", assertive ? "assertive" : "polite");
    region.setAttribute("aria-atomic", "true");
    document.body.appendChild(region);
  }
  return region;
}

export // Only elements this module created (the class marks them) count; a spinner or banner elsewhere
// in the page that happens to carry role="status" or role="alert" is never adopted or written to.
function ensureRegions() {
  return {
    status: ensureRegion("status", false),
    alert: ensureRegion("alert", true),
  };
}

const nextFrame = (fn) =>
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
