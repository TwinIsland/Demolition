export interface GraphicsSettings {
  scale: number;
  shadows: "off" | "medium" | "high";
  occlusion: boolean;
  grain: boolean;
  /** Surface weathering, rain density and ripple quality. */
  detail: "low" | "medium" | "high";
  /** Mirror the scene in wet ground. Renders the arena a second time at quarter resolution. */
  reflections: boolean;
  /**
   * Frames per second the game draws at most. "auto" follows the display, and settles on 60 when a
   * faster display cannot be kept up with: frames that alternate between one and two refreshes
   * look worse than a steady 60.
   */
  frameCap?: FrameCap;
}
export type FrameCap = "auto" | "off" | "60" | "30";
const FRAME_CAPS: readonly FrameCap[] = ["auto", "off", "60", "30"];
/**
 * Device pixels a frame may have at each render scale, whatever the size of the window. A 1080p
 * window fits at every scale; larger and denser screens are drawn below their native resolution.
 */
const PIXEL_BUDGET: readonly [scale: number, pixels: number][] = [
  [0.7, 1.1e6],
  [0.85, 1.6e6],
  [1, 2.2e6],
];
/** Dense panels report 2 or 3; shading every one of those pixels buys little over 1.5. */
const MAX_PIXEL_RATIO = 1.5;
/** The pixel ratio to render a `width` x `height` (CSS pixels) view at. */
export function renderPixelRatio(settings: GraphicsSettings, width: number, height: number) {
  const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO) * settings.scale;
  const budget = (PIXEL_BUDGET.find(([scale]) => settings.scale <= scale) ?? PIXEL_BUDGET[2])[1];
  const area = Math.max(1, width * height);
  return Math.min(ratio, Math.sqrt(budget / area));
}
export const GRAPHICS_PRESETS = {
  performance: {
    scale: 0.7,
    shadows: "off",
    occlusion: false,
    grain: false,
    detail: "low",
    reflections: false,
  },
  balanced: {
    scale: 0.85,
    shadows: "medium",
    occlusion: false,
    grain: false,
    detail: "medium",
    reflections: false,
  },
  high: { scale: 1, shadows: "high", occlusion: true, grain: true, detail: "high", reflections: true },
} as const satisfies Record<string, GraphicsSettings>;
export type GraphicsPreset = keyof typeof GRAPHICS_PRESETS;
const STORAGE_KEY = "demolition-graphics";
export function readGraphics(): GraphicsSettings {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (
      value &&
      [0.7, 0.85, 1].includes(value.scale) &&
      ["off", "medium", "high"].includes(value.shadows) &&
      typeof value.occlusion === "boolean" &&
      typeof value.grain === "boolean"
    ) {
      // Settings saved before these options existed follow the preset of the same render scale.
      const preset =
        value.scale < 0.8
          ? GRAPHICS_PRESETS.performance
          : value.scale < 1
            ? GRAPHICS_PRESETS.balanced
            : GRAPHICS_PRESETS.high;
      return {
        ...value,
        detail: ["low", "medium", "high"].includes(value.detail) ? value.detail : preset.detail,
        reflections: typeof value.reflections === "boolean" ? value.reflections : preset.reflections,
        frameCap: FRAME_CAPS.includes(value.frameCap) ? value.frameCap : "auto",
      };
    }
  } catch {}
  return { ...GRAPHICS_PRESETS.high, frameCap: "auto" };
}
/** False until the player, or the first-launch benchmark, has stored a choice. */
export function hasSavedGraphics() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return true;
  }
}
export function saveGraphics(settings: GraphicsSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}
