import { language, t } from "../../i18n";
import { STAFF } from "../../ui/credits-data";
import type { Stage } from "../stage";
import { ENDING_SKINS, type Ending } from "./unlocks";
import { unlockIllustration } from "../gallery";
import { LULU_PORTRAITS, STORY_SKINS, ZERO_PORTRAITS, ZHANGSAN_PORTRAITS } from "../assets";

export interface Roll {
  /** Resolves true when the roll has run out, false if it was disposed first. */
  readonly done: Promise<boolean>;
  /** The action key leaves only after the full credits have finished. */
  act(): void;
  paused: boolean;
  dispose(): void;
}

/** Stage heights per second: the whole roll takes a little over half a minute. */
const SPEED = 0.085;
const HOLD_MS = 4200;

/** Who appeared, with a face where the story has one: a dialogue portrait, or the head of a skin. */
const CAST: readonly { name: string; portrait?: string; skin?: string }[] = [
  { name: "零", portrait: ZERO_PORTRAITS.sincere },
  { name: "露露", portrait: LULU_PORTRAITS.impressed },
  { name: "张三", portrait: ZHANGSAN_PORTRAITS.smile },
  { name: "蓝屏", skin: STORY_SKINS["story-bluescreen"] },
  { name: "弹窗", skin: STORY_SKINS["story-popup"] },
  { name: "杀毒", skin: STORY_SKINS["story-antivirus"] },
  { name: "妈妈" },
];
const MUSIC: readonly [string, string][] = [
  ["电动少女 (8-Bit Remix)", "Chinese Football"],
  ["Share Friendship", "黒魔"],
  ["Clumsy Communication", "黒魔"],
  ["献花の番人", "黒魔"],
  ["电动少女", "Chinese Football"],
];

const escape = (text: string) =>
  text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const block = (title: string, rows: readonly (readonly [string, string])[]) => `
  <section><h3>${t(title)}</h3>${rows
    .map(
      ([left, right]) => `<p><b>${escape(t(left))}</b>${right ? `<span>${escape(t(right))}</span>` : ""}</p>`,
    )
    .join("")}</section>`;
const face = (member: (typeof CAST)[number]) =>
  member.portrait
    ? `<img class="credits-face" alt="" src="${member.portrait}" />`
    : member.skin
      ? `<i class="credits-face" style="--skin: url('${member.skin}')"></i>`
      : `<i class="credits-face"></i>`;
const cast = () => `
  <section class="credits-cast"><h3>${t("登场")}</h3>${CAST.map(
    (member) => `<p>${face(member)}<b>${escape(t(member.name))}</b></p>`,
  ).join("")}</section>`;

/**
 * The story's own credits: its cast and its songs rolling up over the ending's last picture,
 * then the skin the ending leaves behind. The game's full list of third-party assets stays in
 * the main menu's credits.
 */
export function rollCredits(
  stage: Stage,
  ending: Ending,
  backdrop: string | undefined,
  firstTime: boolean,
): Roll {
  if (backdrop) unlockIllustration(backdrop);
  const layer = document.createElement("div");
  layer.className = "shutdown-credits";
  const reward = ENDING_SKINS[ending];
  layer.innerHTML = `
    ${backdrop ? `<img alt="" src="${backdrop}" />` : ""}
    <div class="credits-shade"></div>
    <div class="credits-column">
      ${cast()}
      ${block("音乐", MUSIC)}
      ${block(
        "制作",
        STAFF.map(({ role, names }) => [role[language === "en" ? 1 : 0], names.join(" · ")] as const),
      )}
      <section><p class="credits-note">${t("第三方素材的完整名单见主菜单「致谢」。")}</p></section>
      <footer>${t("感谢游玩。")}</footer>
    </div>
    <div class="credits-reward" hidden>
      <small>${t(firstTime ? "皮肤解锁" : "皮肤已解锁")}</small>
      <b>${t("「{0}」", t(reward.name))}</b>
      <span>${t(ending === "home" ? "她说才不是送给你的。" : "他坚持这套衣服叫「漆黑之翼」。")}</span>
      <i><kbd>E</kbd> ${t("返回主菜单")}</i>
    </div>`;
  stage.root.querySelector(".story-dialogue")!.before(layer);
  const column = layer.querySelector<HTMLElement>(".credits-column")!;
  const card = layer.querySelector<HTMLElement>(".credits-reward")!;

  let offset = 0,
    last = 0,
    frame = 0,
    finished = false,
    rewardTime = 0,
    over = false,
    settle: (finished: boolean) => void = () => {};
  const done = new Promise<boolean>((resolve) => (settle = resolve));
  const roll: Roll = {
    done,
    paused: false,
    act() {
      if (finished && !roll.paused && !over) {
        over = true;
        settle(true);
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      layer.remove();
      settle(false);
    },
  };
  layer.addEventListener("click", () => roll.act());
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = roll.paused || !last ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    const height = layer.clientHeight;
    if (!height) return;
    if (!finished) {
      offset += dt * SPEED * height;
      column.style.translate = `0 ${height - offset}px`;
      if (offset < height + column.offsetHeight) return;
      // The column has left the picture: the reward comes up and waits.
      column.hidden = true;
      card.hidden = false;
      stage.host.menu("accept");
      finished = true;
    } else if (!over) {
      rewardTime += dt;
      if (rewardTime > (HOLD_MS * 4) / 1000) {
        over = true;
        settle(true);
      }
    }
  };
  frame = requestAnimationFrame(tick);
  return roll;
}
