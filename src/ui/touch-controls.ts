import type { KeyboardAgent } from "../agents/keyboard-agent";
import type { Equipment } from "../core/types";
import type { Action } from "../input/bindings";
import { t } from "../i18n";
import { icon } from "./icons";
import "./touch-controls.css";

/**
 * What the fingers are driving: a first-person operator, the overhead walk, a story room that
 * reads keys, or nothing (menus, films and dialogs take ordinary taps).
 */
export type TouchMode = "first-person" | "overhead" | "story" | "none";

export interface TouchHost {
  agent: KeyboardAgent;
  pause(): void;
  toggleSupply(): void;
  equip(id: Equipment): void;
}

/** Finger travel, in real pixels, from the stick's centre to its rim. */
const STICK_REACH = 56;
const DEAD_ZONE = 0.16;
/** Past this share of the reach the operator sprints. */
const SPRINT_AT = 0.94;
/** A finger covers the screen in far fewer pixels than a mouse covers a desk. */
const LOOK_GAIN = 2.6;
/** Story rooms read these keys; the stick holds them down. */
const STORY_KEYS = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" } as const;
/** Anything that takes a tap itself, so the finger on it neither walks nor turns the view. */
const TAPPABLE =
  "button, a, input, select, label, summary, [data-gear], [data-supply], [data-option], .strike-tablet, #perk-tray";

const BUTTONS: readonly { id: string; label: string; glyph: string; modes: string }[] = [
  { id: "use", label: "使用装备 / 投掷", glyph: icon("bomb"), modes: "first-person overhead" },
  { id: "jump", label: "跳跃", glyph: "<b>⤒</b>", modes: "first-person" },
  { id: "build", label: "建造木箱", glyph: "<b>▣</b>", modes: "first-person overhead" },
  { id: "gear", label: "切换装备", glyph: "<b>⇄</b>", modes: "first-person" },
  { id: "supply", label: "补给", glyph: icon("coin"), modes: "first-person" },
  { id: "act", label: "调查 / 继续", glyph: "<b>E</b>", modes: "story" },
  // A match has its pause button in the top bar already.
  { id: "pause", label: "暂停", glyph: icon("pause"), modes: "story" },
];

/**
 * On-screen controls for a touch screen, laid out like a console shooter on a phone: a stick under
 * the left thumb, the view under the right one, and the actions around it. It adds no rules of
 * its own: every control ends in the same call a key or the mouse would have made.
 */
export class TouchControls {
  private readonly root = document.createElement("div");
  private readonly stickView = document.createElement("div");
  private readonly knob = document.createElement("i");
  private mode: TouchMode = "none";
  private stick?: { id: number; x: number; y: number };
  private look?: { id: number; x: number; y: number };
  private storyHeld = new Set<string>();
  /** The equipment wheel, which a tap on the gear button brings to the middle of the screen. */
  private readonly wheel: HTMLElement | null;
  private readonly listeners = new AbortController();

  constructor(
    private readonly app: HTMLElement,
    private readonly host: TouchHost,
  ) {
    this.root.className = "touch-controls";
    this.stickView.className = "touch-stick";
    this.stickView.hidden = true;
    this.stickView.append(this.knob);
    this.root.append(this.stickView);
    for (const { id, label, glyph, modes } of BUTTONS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "touch-button";
      button.dataset.touch = id;
      button.dataset.modes = modes;
      button.setAttribute("aria-label", t(label));
      button.innerHTML = glyph;
      this.root.append(button);
    }
    app.append(this.root);
    this.wheel = app.querySelector<HTMLElement>("#equipment-wheel");
    const { signal } = this.listeners;
    // On press, not on release: a bomb planted when the thumb lifts is a bomb planted late.
    this.root.addEventListener("pointerdown", (event) => this.onButton(event), { signal });
    // The click that follows the press has done its work already; the menus need not hear it.
    this.root.addEventListener("click", (event) => event.stopPropagation(), { signal });
    app.addEventListener(
      "click",
      (event) => {
        const gear = (event.target as Element).closest<HTMLElement>("[data-gear]")?.dataset.gear;
        if (!gear || this.mode !== "first-person") return;
        this.host.equip(gear);
        this.wheel?.classList.remove("touch-open");
      },
      { signal },
    );
    window.addEventListener("pointerdown", (event) => this.onDown(event), { signal });
    window.addEventListener("pointermove", (event) => this.onMove(event), { signal });
    for (const name of ["pointerup", "pointercancel"] as const)
      window.addEventListener(name, (event) => this.onUp(event), { signal });
    window.addEventListener("blur", () => this.release(), { signal });
  }

  /** Called every frame with what the fingers drive now. */
  sync(mode: TouchMode) {
    if (mode === this.mode) return;
    this.release();
    this.mode = mode;
    if (mode === "none") delete this.app.dataset.touch;
    else this.app.dataset.touch = mode;
  }

  private onButton(event: PointerEvent) {
    const id = (event.target as Element).closest<HTMLElement>("[data-touch]")?.dataset.touch;
    if (!id) return;
    event.preventDefault();
    const { agent } = this.host;
    if (id === "pause") this.host.pause();
    else if (id === "supply") this.host.toggleSupply();
    else if (id === "gear") this.wheel?.classList.toggle("touch-open");
    else if (id === "act") {
      this.key("KeyE", true);
      this.key("KeyE", false);
    } else agent.tap(id as Action);
  }

  private onDown(event: PointerEvent) {
    if (this.mode === "none" || (event.target as Element).closest?.(TAPPABLE)) return;
    this.wheel?.classList.remove("touch-open");
    const point = { id: event.pointerId, x: event.clientX, y: event.clientY };
    // The left of the screen walks; the rest of it turns the view, where there is one to turn.
    if (!this.stick && event.clientX < innerWidth * 0.42) {
      this.stick = point;
      this.stickView.hidden = false;
      this.stickView.style.left = point.x + "px";
      this.stickView.style.top = point.y + "px";
      this.knob.style.transform = "";
    } else if (!this.look && this.mode === "first-person") this.look = point;
  }

  private onMove(event: PointerEvent) {
    if (event.pointerId === this.look?.id) {
      const scale = LOOK_GAIN / this.scale;
      this.host.agent.look((event.clientX - this.look.x) * scale, (event.clientY - this.look.y) * scale);
      this.look.x = event.clientX;
      this.look.y = event.clientY;
      return;
    }
    const stick = this.stick;
    if (event.pointerId !== stick?.id) return;
    const reach = STICK_REACH * this.scale;
    let x = (event.clientX - stick.x) / reach,
      y = (event.clientY - stick.y) / reach;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    this.knob.style.transform = `translate(${x * reach}px, ${y * reach}px)`;
    if (length < DEAD_ZONE) x = y = 0;
    this.steer(x, y, length >= SPRINT_AT);
  }

  private onUp(event: PointerEvent) {
    if (event.pointerId === this.look?.id) this.look = undefined;
    if (event.pointerId !== this.stick?.id) return;
    this.stick = undefined;
    this.stickView.hidden = true;
    this.steer(0, 0, false);
  }

  private steer(x: number, y: number, sprint: boolean) {
    if (this.mode !== "story") {
      this.host.agent.setStick(x, y, sprint);
      return;
    }
    // A story room walks on four keys, so the stick presses and lets go of them.
    const want = new Set<string>();
    if (Math.abs(x) > 0.4) want.add(x > 0 ? STORY_KEYS.right : STORY_KEYS.left);
    if (Math.abs(y) > 0.4) want.add(y > 0 ? STORY_KEYS.down : STORY_KEYS.up);
    for (const code of this.storyHeld) if (!want.has(code)) this.key(code, false);
    for (const code of want) if (!this.storyHeld.has(code)) this.key(code, true);
    this.storyHeld = want;
  }

  private key(code: string, down: boolean) {
    window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true }));
  }

  /** Lets go of everything, as when the fingers are handed another screen. */
  private release() {
    this.look = this.stick = undefined;
    this.stickView.hidden = true;
    this.wheel?.classList.remove("touch-open");
    for (const code of this.storyHeld) this.key(code, false);
    this.storyHeld.clear();
    this.host.agent.setStick(0, 0);
  }

  /** Layout pixels per real pixel (see `fitTouchViewport`). */
  private get scale() {
    return Number(getComputedStyle(document.documentElement).getPropertyValue("--touch-scale")) || 1;
  }

  dispose() {
    this.release();
    this.listeners.abort();
    this.root.remove();
  }
}
