/**
 * True on phones and tablets: no hover and a finger for a pointer. `?touch` in the address forces
 * it, to try the touch controls with a mouse.
 */
export const TOUCH =
  typeof matchMedia === "function" &&
  (new URLSearchParams(location.search).has("touch") ||
    (matchMedia("(hover: none) and (pointer: coarse)").matches && navigator.maxTouchPoints > 0));

/**
 * The menus are laid out for a window at least this tall. A phone held sideways is shorter, so
 * the page is laid out as if it were this tall and the browser scales it down to the screen.
 */
const MIN_HEIGHT = 540;

/**
 * Marks the page as touch-driven and fits the layout viewport to a phone: `--touch-scale` is how
 * many layout pixels make one real one, for the controls that must stay finger-sized.
 */
export function fitTouchViewport() {
  if (!TOUCH) return;
  const html = document.documentElement;
  html.classList.add("touch");
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  let applied = 0;
  const fit = () => {
    const aspect = innerWidth / Math.max(1, innerHeight);
    const device =
      aspect >= 1 ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    // Upright, the game only asks to be turned: lay that out at the device's own size.
    const width = aspect >= 1 ? Math.max(device, Math.round(MIN_HEIGHT * aspect)) : device;
    html.style.setProperty("--touch-scale", (width / device).toFixed(3));
    // The address bar sliding away changes the aspect a little; do not chase every pixel of it.
    if (Math.abs(width - applied) < 12) return;
    applied = width;
    meta.content = `width=${width},viewport-fit=cover,user-scalable=no`;
  };
  fit();
  addEventListener("resize", fit);
  addEventListener("orientationchange", () => {
    applied = 0;
    setTimeout(fit, 250);
  });
}

/** `ScreenOrientation.lock` is missing from the DOM typings and from some browsers. */
type OrientationLock = ScreenOrientation & { lock?: (orientation: string) => Promise<void> };

/** True when the page already fills the screen: installed to the home screen, or full screen. */
export const fillsScreen = () =>
  !!document.fullscreenElement ||
  matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Full screen and held sideways, as far as this browser allows. Needs a tap to be under way. */
export async function enterFullscreen() {
  if (!document.fullscreenEnabled || fillsScreen()) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as OrientationLock).lock?.("landscape");
  } catch {
    // Refused, or the orientation cannot be locked here: the game plays on as it was.
  }
}

/**
 * A phone's browser bars take a fifth of a sideways screen, so on a touch device the game goes
 * full screen the way a video does: on the first tap, and again on a tap that starts playing if
 * the browser has dropped out of it since. The full screen button still leaves it for good.
 */
export function holdFullscreen() {
  if (!TOUCH || !document.fullscreenEnabled) return;
  const STARTS = "#start, #room-confirm, #deploy, #resume, [data-story]";
  let first = true,
    declined = false;
  addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : undefined;
      if (target?.closest("#fullscreen")) {
        // The button's own handler toggles; leaving full screen through it is a choice to keep.
        declined = !!document.fullscreenElement;
        first = false;
        return;
      }
      if (declined || !(first || target?.closest(STARTS))) return;
      first = false;
      void enterFullscreen();
    },
    true,
  );
}
