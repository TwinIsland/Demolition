import { t } from "../i18n";
import { TOUCH, fillsScreen } from "../input/touch";
import "./device-notice.css";

/** The menu needs room; a touch screen brings its own controls and only has to be held sideways. */
const UPRIGHT = "(orientation: portrait)";
const TOO_SMALL = "(max-width: 899px), (max-height: 519px)";
const DISMISSED_KEY = "demolition-device-notice-dismissed";

/**
 * Asks for the phone to be turned sideways, or, with a mouse, for a larger window. It only
 * advises: the player can continue, and the notice goes away by itself once there is room.
 */
export function mountDeviceNotice() {
  const queries = [matchMedia(TOUCH ? UPRIGHT : TOO_SMALL)];
  let dismissed = false;
  try {
    dismissed = sessionStorage.getItem(DISMISSED_KEY) === "1";
  } catch {}

  const notice = document.createElement("section");
  notice.id = "device-notice";
  notice.hidden = true;
  notice.setAttribute("role", "dialog");
  notice.setAttribute("aria-modal", "true");
  document.body.append(notice);

  const sync = () => {
    const show = !dismissed && queries.some((query) => query.matches);
    if (show === !notice.hidden) return;
    if (show) {
      // Built on demand so it uses the language in effect when it appears.
      notice.innerHTML = `<div class="device-notice-card"><img src="./assets/menu/insignia.png" alt=""><h2></h2><p></p><button type="button"></button></div>`;
      notice.querySelector("h2")!.textContent = TOUCH ? t("请把设备横过来") : t("为获得最佳体验，请放大窗口");
      notice.querySelector("p")!.textContent = TOUCH
        ? t("爆破前线在横屏下游玩：左手摇杆移动，右手拖动转视角。")
        : t("爆破前线需要键盘和鼠标，并且在更大的窗口里效果最好。");
      notice.querySelector("button")!.textContent = t("仍然继续");
    }
    notice.hidden = !show;
  };
  notice.addEventListener("click", (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    dismissed = true;
    try {
      sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {}
    sync();
  });
  for (const query of queries) query.addEventListener("change", sync);
  sync();
}

const INSTALL_HINT_KEY = "demolition-install-hint-seen";

/**
 * An iPhone's browser cannot put a page full screen, but a page added to the home screen opens
 * without the browser's bars. Says so once, on a touch device with no full screen of its own.
 */
export function mountInstallHint() {
  if (!TOUCH || document.fullscreenEnabled || fillsScreen()) return;
  try {
    if (localStorage.getItem(INSTALL_HINT_KEY) === "1") return;
  } catch {}
  const hint = document.createElement("aside");
  hint.id = "install-hint";
  hint.setAttribute("role", "status");
  hint.innerHTML = `<p><strong></strong><span></span></p><button type="button"></button>`;
  hint.querySelector("strong")!.textContent = t("想要全屏游玩？");
  hint.querySelector("span")!.textContent = t(
    "点浏览器的“分享”按钮，选择“添加到主屏幕”，再从主屏幕图标打开。",
  );
  hint.querySelector("button")!.textContent = t("知道了");
  hint.querySelector("button")!.addEventListener("click", () => {
    hint.remove();
    try {
      localStorage.setItem(INSTALL_HINT_KEY, "1");
    } catch {}
  });
  document.body.append(hint);
}
