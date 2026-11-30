import * as THREE from "three";
import { t } from "../../i18n";
import { STORY_SKINS } from "../assets";
import type { StoryCue } from "../stage";
import { pick, playFilm, ramp, type Cutscene, type FilmKit } from "./kit";

/** Where each picture of the film starts, in seconds, and where it ends. */
const CUT = {
  menace: 0,
  point: 3,
  caught: 4.8,
  rush: 6.4,
  flurry: 8.4,
  walk: 9.8,
  stars: 11.8,
  pose: 13.8,
  freeze: 16.8,
  end: 19.4,
};
/** The moment the popup hears its own next line, the blast behind his back, the three twinkles. */
const GASP = 5.5,
  BLAST = 10.1,
  TWINKLE = 12.9;
/** Where the three stand, side by side, and how much bigger than him they are. */
const KINGS_Z = -3,
  KING_GAP = 1.8,
  KING_SIZE = 1.25;
const HERO_Z = 2.5;
const BOMBS = 36,
  SPARKS = 48,
  DEBRIS = 90;
/** Screen positions, in film pixels from the middle, of the menace hanging in the air. */
const MENACE: readonly (readonly [number, number, number])[] = [
  [-128, 52, 36],
  [-96, 22, 24],
  [-136, -8, 24],
  [118, 60, 24],
  [134, 26, 36],
  [104, -6, 24],
];
const SHOUTS = 8;

const BACKDROP_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
/** Two flat colours, with the lines a drawn page uses for a shock (spokes) and for speed (streaks). */
const BACKDROP_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform float uSpokes;
  uniform float uStreaks;
  varying vec2 vUv;
  float hash(float n) {
    return fract(sin(n * 127.1) * 43758.5453);
  }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(16.0 / 9.0, 1.0);
    float r = length(p), a = atan(p.y, p.x);
    float beat = floor(uTime * 12.0);
    vec3 color = mix(uLow, uHigh, step(0.0, p.y + 0.06 * sin(p.x * 6.0 + uTime * 1.5)));
    float spoke = step(0.55, hash(floor(a * 44.0 / 6.2831853) + beat * 17.0));
    color = mix(color, vec3(1.0), uSpokes * spoke * smoothstep(0.2, 0.55, r));
    float row = floor(vUv.y * 45.0);
    float streak = step(0.68, hash(row + beat * 3.1)) * step(hash(row * 7.3 + beat), fract(vUv.x + hash(row + beat)));
    color = mix(color, vec3(1.0), uStreaks * streak);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }`;

type Actor = ReturnType<FilmKit["figure"]>;

/**
 * What "really" happened in the last second of the last fight, as he will tell it from now on:
 * the three loom, he calls the popup's next line before it is said, a rush of far more bombs
 * than he ever carried, a walk away from the blast without looking, three stars in the sky, and
 * a pose that the picture freezes on. Lulu saw it differently. A homage to a certain kind of
 * serial, drawn with the story's own cast, words and sounds. `cue` is asked for each sound.
 */
export function playShowdown(canvas: HTMLCanvasElement, cue: (name: StoryCue) => void): Cutscene {
  // The sounds, in the order they fall due.
  const cues: [number, StoryCue][] = [
    [CUT.menace + 0.1, "power"],
    [CUT.point, "mark"],
    [GASP, "down"],
    [BLAST, "blast"],
    [BLAST + 0.05, "ascendHit"],
    [TWINKLE, "goal"],
    [CUT.freeze, "mark"],
  ];
  for (let at = CUT.rush; at < CUT.walk - 0.1; at += 0.14) cues.push([at, "place"]);
  for (let at = CUT.rush + 0.3; at < CUT.walk - 0.1; at += 0.52) cues.push([at, "blast"]);
  cues.sort((a, b) => a[0] - b[0]);
  let due = 0;

  return playFilm(canvas, CUT.end, (kit) => {
    const { scene, camera } = kit;
    scene.add(new THREE.AmbientLight("#ffffff", 1.5));
    const key = new THREE.DirectionalLight("#fff2d0", 1.8);
    key.position.set(3, 8, 6);
    scene.add(key);
    kit.box([60, 0.2, 60], [0, -0.1, 0], "#1c1230");

    // Everything flat lives on a sheet in front of the lens, measured in film pixels.
    const sheet = new THREE.Group();
    sheet.position.z = -1;
    camera.add(sheet);
    const flat = (map: THREE.Texture | undefined, width: number, height: number, order: number) => {
      const mesh = new THREE.Mesh(
        kit.keep(new THREE.PlaneGeometry(width, height)),
        kit.keep(
          new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
        ),
      );
      mesh.renderOrder = order;
      mesh.visible = false;
      sheet.add(mesh);
      return mesh;
    };
    const paper = (width: number, height: number) => {
      const pixels = document.createElement("canvas");
      pixels.width = width;
      pixels.height = height;
      return pixels;
    };
    const printed = (pixels: HTMLCanvasElement, order: number) => {
      const texture = kit.keep(new THREE.CanvasTexture(pixels));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = texture.minFilter = THREE.NearestFilter;
      return flat(texture, pixels.width, pixels.height, order);
    };
    /** Lettering with an outline, `size` film pixels tall: the pixel font is sharp at 12, 24, 36. */
    const stamp = (source: string, size: number, fill: string, edge: string) => {
      const text = t(source);
      const font = `${size}px "Fusion Pixel 12px", "Noto Sans SC", sans-serif`;
      const pad = Math.ceil(size / 8) + 1;
      const measure = paper(1, 1).getContext("2d")!;
      measure.font = font;
      const pixels = paper(Math.ceil(measure.measureText(text).width) + pad * 2, size + pad * 2);
      const ink = pixels.getContext("2d")!;
      ink.font = font;
      ink.textBaseline = "middle";
      ink.lineJoin = "round";
      ink.lineWidth = pad * 2 - 1;
      ink.strokeStyle = edge;
      ink.strokeText(text, pad, pixels.height / 2);
      ink.fillStyle = fill;
      ink.fillText(text, pad, pixels.height / 2);
      return printed(pixels, 6);
    };
    const show = (mesh: THREE.Mesh, x: number, y: number, size = 1, tilt = 0) => {
      mesh.visible = true;
      mesh.position.set(x, y, 0);
      mesh.scale.setScalar(size);
      mesh.rotation.z = tilt;
    };

    const backdrop = kit.keep(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uLow: { value: new THREE.Color() },
          uHigh: { value: new THREE.Color() },
          uSpokes: { value: 0 },
          uStreaks: { value: 0 },
        },
        vertexShader: BACKDROP_VERTEX,
        fragmentShader: BACKDROP_FRAGMENT,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const wall = new THREE.Mesh(kit.keep(new THREE.PlaneGeometry(320, 180)), backdrop);
    wall.renderOrder = -10;
    wall.frustumCulled = false;
    sheet.add(wall);
    const mood = (low: string, high: string, spokes = 0, streaks = 0) => {
      backdrop.uniforms.uLow.value.set(low);
      backdrop.uniforms.uHigh.value.set(high);
      backdrop.uniforms.uSpokes.value = spokes;
      backdrop.uniforms.uStreaks.value = streaks;
    };

    const menace = MENACE.map(([, , size]) => stamp("ゴ", size, "#c58bff", "#1a0630"));
    const shouts = Array.from({ length: SHOUTS }, (_, i) =>
      stamp("炸", i % 3 ? 36 : 48, i % 2 ? "#fff3b0" : "#ffffff", "#7a1408"),
    );
    const gasp = stamp("！？", 48, "#ffffff", "#0a0f2e");
    const said = [
      "弹窗：关不掉的程序，是不会结束——",
      "零：你的下一句话是「我关一个冒两个」！",
      "弹窗：我关一个冒两个！",
      "弹窗：……哈！？",
      "零：真正的爆破手，从不回头看爆炸。",
      "系统：三个程序已停止响应。",
      "露露：……你刚才明明只丢了一颗。",
      "（并没有。马上继续。）",
    ].map((line) => stamp(line, 12, "#ffffff", "#000000"));
    const caption = (index: number) => show(said[index], 0, -74);

    // The arrow the picture stops under: drawn here, pointing back the way the story came.
    const arrow = (() => {
      const words = t("未完待续");
      const font = '24px "Fusion Pixel 12px", "Noto Sans SC", sans-serif';
      const measure = paper(1, 1).getContext("2d")!;
      measure.font = font;
      const body = Math.ceil(measure.measureText(words).width) + 16;
      const pixels = paper(body + 30, 36);
      const ink = pixels.getContext("2d")!;
      ink.beginPath();
      ink.moveTo(2, 18);
      ink.lineTo(26, 2);
      ink.lineTo(26, 9);
      ink.lineTo(body + 28, 9);
      ink.lineTo(body + 28, 27);
      ink.lineTo(26, 27);
      ink.lineTo(26, 34);
      ink.closePath();
      ink.fillStyle = "#f0cf86";
      ink.fill();
      ink.lineWidth = 2;
      ink.strokeStyle = "#2b1806";
      ink.stroke();
      ink.font = font;
      ink.textBaseline = "middle";
      ink.fillStyle = "#2b1806";
      ink.fillText(words, 30, 19);
      return printed(pixels, 7);
    })();
    const white = flat(undefined, 320, 180, 8);

    const hero = kit.figure(STORY_SKINS["story-zero"]);
    const lulu = kit.figure(STORY_SKINS["story-lulu"]);
    const kings = (["story-bluescreen", "story-popup", "story-antivirus"] as const).map((skin) =>
      kit.figure(STORY_SKINS[skin]),
    );
    const cast = [hero, lulu, ...kings];
    /** Stands an actor up straight at a place; the picture then bends them as it likes. */
    const stand = (actor: Actor, x: number, z: number, yaw: number, size = 1) => {
      const { group, rig } = actor;
      group.visible = true;
      group.position.set(x, size, z);
      group.rotation.set(0, yaw, 0);
      group.scale.setScalar(size);
      rig.rotation.set(0, 0, 0);
      const { head, leftArm, rightArm, leftLeg, rightLeg } = rig.skin;
      for (const part of [head, leftArm, rightArm, leftLeg, rightLeg]) part.rotation.set(0, 0, 0);
      return rig.skin;
    };
    /** One hand over the face, the other flung out, feet apart, leaning back: a pose and a half. */
    const strike = (actor: Actor, amount = 1) => {
      const { head, leftArm, rightArm, leftLeg, rightLeg } = actor.rig.skin;
      actor.rig.rotation.x = -0.16 * amount;
      actor.rig.rotation.z = 0.1 * amount;
      leftArm.rotation.set(-2.5 * amount, 0, -0.6 * amount);
      rightArm.rotation.set(0, 0, -1.9 * amount);
      leftLeg.rotation.z = 0.32 * amount;
      rightLeg.rotation.z = -0.38 * amount;
      head.rotation.set(0.12 * amount, -0.3 * amount, 0.22 * amount);
    };
    const line = (i: number) => (i - 1) * KING_GAP;
    const loom = (time: number) =>
      kings.map((king, i) => {
        const skin = stand(king, line(i), KINGS_Z, 0, KING_SIZE);
        king.group.position.y += Math.sin(time * 1.6 + i * 2) * 0.04;
        skin.leftArm.rotation.z = 0.18;
        skin.rightArm.rotation.z = -0.18;
        return skin;
      });

    const bombs = kit.swarm(BOMBS, "#17131f", 0.24);
    const fuses = kit.swarm(BOMBS, "#ffb326", 0.08);
    const sparks = kit.swarm(SPARKS, "#ff8a1e", 0.3);
    const flash = kit.swarm(SPARKS, "#fff6c0", 0.3);
    const debris = kit.swarm(DEBRIS, "#ffc23c", 0.4);
    const smoke = kit.swarm(DEBRIS, "#ff5a1e", 0.5);
    const stars = kit.swarm(15, "#fffbe0", 0.5);
    const spot = new THREE.Vector3(),
      aim = new THREE.Vector3();
    const clear = () => {
      spot.set(0, -50, 0);
      for (const [swarm, count] of [
        [bombs, BOMBS],
        [fuses, BOMBS],
        [sparks, SPARKS],
        [flash, SPARKS],
        [debris, DEBRIS],
        [smoke, DEBRIS],
      ] as const)
        for (let i = 0; i < count; i++) swarm.place(i, spot, 0);
      for (let i = 0; i < 15; i++) stars.place(i, spot, 0);
    };
    const look = (
      from: [number, number, number],
      to: [number, number, number],
      fov = 48,
      shake = 0,
      time = 0,
    ) => {
      const beat = Math.floor(time * 30);
      camera.position.set(
        from[0] + (pick(beat, 1) - 0.5) * shake,
        from[1] + (pick(beat, 2) - 0.5) * shake,
        from[2] + (pick(beat, 3) - 0.5) * shake,
      );
      camera.lookAt(aim.set(...to));
      camera.fov = fov;
    };
    /** The menace in the air: one mark after another, and none of them can keep still. */
    const rumble = (time: number, since: number) => {
      const beat = Math.floor(time * 18);
      MENACE.forEach(([x, y], i) => {
        const age = since - 0.3 - i * 0.32;
        if (age < 0) return;
        const pop = 1 + 0.5 * (1 - ramp(0, 0.18, age));
        show(menace[i], x + (pick(beat, i) - 0.5) * 3, y + (pick(beat, i + 9) - 0.5) * 3, pop, -0.12);
      });
    };
    /** Shouted lettering, a new one every tenth of a second, wherever there is room. */
    const shout = (time: number, since: number, reach: number) => {
      const beat = Math.floor(since * 10);
      for (let back = 0; back < 3; back++) {
        const n = beat - back;
        if (n < 0) continue;
        const age = since * 10 - n;
        const side = n % 2 ? 1 : -1;
        show(
          shouts[n % SHOUTS],
          side * (40 + pick(n, 4) * reach),
          (pick(n, 5) - 0.4) * 110,
          0.7 + 0.5 * ramp(0, 0.8, age) + (back ? 0 : 0.2 * Math.sin(time * 60)),
          (pick(n, 6) - 0.5) * 0.7,
        );
      }
    };
    /** Sparks jumping about a point for as long as it is being hit. */
    const pepper = (at: THREE.Vector3, time: number, from: number, count: number, reach: number) => {
      const beat = Math.floor(time * 16);
      for (let i = from; i < from + count; i++) {
        const lit = pick(i, beat) > 0.45;
        spot.set(
          at.x + (pick(i, beat + 1) - 0.5) * reach,
          at.y + (pick(i, beat + 2) - 0.5) * reach * 1.3,
          at.z + (pick(i, beat + 3) - 0.5) * reach,
        );
        sparks.place(i, spot, lit ? 0.5 + pick(i, beat + 4) : 0);
        spot.x += 0.2;
        spot.y += 0.25;
        flash.place(i, spot, lit && pick(i, beat + 5) > 0.5 ? 0.6 : 0);
      }
    };

    return (time) => {
      while (due < cues.length && time >= cues[due][0]) cue(cues[due++][1]);
      backdrop.uniforms.uTime.value = time;
      clear();
      for (const mesh of [...menace, ...shouts, ...said, gasp, arrow, white]) mesh.visible = false;
      for (const actor of cast) actor.group.visible = false;
      canvas.style.filter = time >= CUT.freeze ? "sepia(0.85) contrast(1.15)" : "";

      if (time < CUT.point) {
        // Over his shoulder, from the ground: the three of them, and the air itself complaining.
        const since = time - CUT.menace;
        mood("#200a3c", "#5b1c9c");
        const skin = stand(hero, 0, HERO_Z, Math.PI);
        skin.leftArm.rotation.z = 0.35;
        skin.rightArm.rotation.z = -0.35;
        skin.leftLeg.rotation.z = 0.2;
        skin.rightLeg.rotation.z = -0.2;
        loom(time);
        look([1.5, 0.45, 5.4 - since * 0.22], [0, 1.9, KINGS_Z], 50);
        rumble(time, since);
        if (since > 1.3) caption(0);
      } else if (time < CUT.caught) {
        // He points. He has always wanted to say this.
        const since = time - CUT.point;
        mood("#e0401e", "#f2b01e", 1);
        const skin = stand(hero, 0, HERO_Z, Math.PI);
        hero.rig.rotation.x = -0.14;
        skin.rightArm.rotation.x = -Math.PI / 2 - 0.1;
        skin.rightArm.rotation.z = 0.12;
        skin.leftArm.rotation.set(-2.5, 0, -0.6);
        skin.leftLeg.rotation.z = 0.3;
        skin.rightLeg.rotation.z = -0.3;
        skin.head.rotation.z = 0.2;
        look(
          [-0.75, 0.8, 0.5],
          [0.05, 1.7, HERO_Z],
          62 - 16 * ramp(0, 0.16, since),
          0.05 * (1 - ramp(0, 0.4, since)),
          time,
        );
        caption(1);
      } else if (time < CUT.rush) {
        // The popup says exactly that, and then hears itself.
        const since = time - CUT.caught;
        const shocked = time >= GASP;
        const jolt = shocked ? 1 - ramp(0, 0.5, time - GASP) : 0;
        if (shocked) mood("#0a0f2e", "#1b2a6b", 0, 0.6);
        else mood("#200a3c", "#5b1c9c");
        const skins = loom(time);
        if (shocked) {
          const popup = skins[1];
          kings[1].group.position.x += (pick(Math.floor(time * 30), 7) - 0.5) * 0.12;
          kings[1].rig.rotation.x = -0.22;
          popup.head.rotation.x = -0.45;
          popup.leftArm.rotation.z = 2.3;
          popup.rightArm.rotation.z = -2.3;
          skins[0].head.rotation.y = 0.9;
          skins[2].head.rotation.y = -0.9;
          show(gasp, 86, 48, 1 + jolt * 0.8, -0.15);
        } else {
          skins[1].rightArm.rotation.x = -1.2 + Math.sin(since * 9) * 0.25;
        }
        look([0.55, 2.0, -0.4 - jolt * 0.5], [0, 2.15, KINGS_Z], 44, jolt * 0.1, time);
        caption(shocked ? 3 : 2);
      } else if (time < CUT.flurry) {
        // From the side: more bombs a second than he has carried in his life.
        const since = time - CUT.rush;
        mood("#ff5a1e", "#ffd23c", 0, 1);
        const skin = stand(hero, 0, HERO_Z, Math.PI);
        hero.rig.rotation.x = 0.28;
        skin.rightArm.rotation.x = -Math.PI / 2 + Math.sin(time * 46) * 0.95;
        skin.leftArm.rotation.x = -Math.PI / 2 - Math.sin(time * 46) * 0.95;
        skin.leftLeg.rotation.x = 0.35;
        skin.rightLeg.rotation.x = -0.35;
        kings.forEach((king, i) => {
          const beat = Math.floor(time * 24);
          stand(
            king,
            line(i) * 0.6 + (pick(beat, i) - 0.5) * 0.16,
            KINGS_Z - since * 0.3 + (i - 1) * 0.9,
            0,
            KING_SIZE,
          );
          king.rig.rotation.x = -0.2 - pick(beat, i + 3) * 0.2;
          king.rig.skin.head.rotation.x = -0.4;
          king.rig.skin.leftArm.rotation.z = 0.9 + pick(beat, i + 6);
          king.rig.skin.rightArm.rotation.z = -0.9 - pick(beat, i + 8);
        });
        for (let i = 0; i < BOMBS; i++) {
          const along = (since * 2.6 + i / BOMBS + pick(i, 1) * 0.2) % 1;
          spot.set(
            (pick(i, 2) - 0.5) * 2.2 * along,
            1.25 + (pick(i, 3) - 0.5) * 0.9 + Math.sin(along * Math.PI) * 0.7,
            THREE.MathUtils.lerp(HERO_Z - 0.6, KINGS_Z + 0.4, along),
          );
          bombs.place(i, spot, 1);
          spot.y += 0.17;
          fuses.place(i, spot, 1);
        }
        pepper(aim.set(0, 1.5, KINGS_Z - since * 0.3 + 0.5), time, 0, SPARKS, 3.2);
        look([7.2, 1.3, -0.3], [0, 1.35, -0.3], 48, 0.14, time);
        shout(time, since, 100);
      } else if (time < CUT.walk) {
        // And from the front, because the arms deserve it.
        const since = time - CUT.flurry;
        mood("#e0401e", "#ffd23c", 1);
        const skin = stand(hero, 0, HERO_Z, Math.PI);
        hero.rig.rotation.x = 0.2;
        skin.rightArm.rotation.set(-Math.PI / 2 + Math.sin(time * 52) * 0.5, 0, Math.cos(time * 52) * 0.5);
        skin.leftArm.rotation.set(-Math.PI / 2 - Math.sin(time * 52) * 0.5, 0, -Math.cos(time * 52) * 0.5);
        skin.head.rotation.x = 0.12;
        for (let i = 0; i < BOMBS; i++) {
          const along = (since * 3.2 + i / BOMBS) % 1;
          const turn = pick(i, 1) * Math.PI * 2;
          spot.set(
            Math.cos(turn) * (0.3 + along * 2.4),
            1.45 + Math.sin(turn) * (0.2 + along * 1.5),
            HERO_Z - 0.7 - along * 3.4,
          );
          bombs.place(i, spot, 1);
          spot.y += 0.17;
          fuses.place(i, spot, 1);
        }
        look([0, 1.5, -0.2], [0, 1.55, HERO_Z], 40 - since * 4, 0.1, time);
        shout(time, since, 90);
      } else if (time < CUT.stars) {
        // He walks off. It goes up behind him. He does not look, and it costs him a great deal.
        const since = time - CUT.walk;
        const boom = time - BLAST;
        if (boom < 0) mood("#200a3c", "#5b1c9c");
        else mood("#ff7a1e", "#fff0a0", 1 - ramp(0.3, 1.2, boom));
        const step = since * 5;
        const skin = stand(hero, 0.2, HERO_Z + since * 0.5, 0);
        skin.leftLeg.rotation.x = Math.sin(step) * 0.5;
        skin.rightLeg.rotation.x = -Math.sin(step) * 0.5;
        skin.leftArm.rotation.x = -Math.sin(step) * 0.4;
        skin.rightArm.rotation.x = Math.sin(step) * 0.4;
        skin.head.rotation.x = -0.1;
        kings.forEach((king, i) => {
          stand(king, line(i), KINGS_Z, 0, KING_SIZE);
          if (boom < 0) return;
          // Up and away, each on its own heading, turning over and over.
          king.group.position.x += (i - 1) * boom * 4;
          king.group.position.y += boom * 14 - boom * boom * 2;
          king.group.position.z -= boom * 3;
          king.group.rotation.set(boom * (5 + i), boom * 3, boom * (4 - i));
        });
        if (boom >= 0) {
          const out = 1 - (1 - Math.min(1, boom / 1.4)) ** 2;
          for (let i = 0; i < DEBRIS; i++) {
            const turn = pick(i, 1) * Math.PI * 2,
              lift = pick(i, 2) * Math.PI * 0.5,
              reach = (2 + pick(i, 3) * 7) * out;
            spot.set(
              Math.cos(turn) * Math.cos(lift) * reach,
              0.4 + Math.sin(lift) * reach,
              KINGS_Z + Math.sin(turn) * Math.cos(lift) * reach * 0.6,
            );
            const size = (0.6 + pick(i, 4) * 1.4) * (1 - ramp(0.5, 1.5, boom));
            (i % 2 ? debris : smoke).place(i, spot, size);
          }
          show(white, 0, 0);
          (white.material as THREE.MeshBasicMaterial).opacity = 1 - ramp(0, 0.35, boom);
        }
        look(
          [-0.5, 0.9, 6.4 + since * 0.5],
          [0, 1.9, 0],
          50,
          boom >= 0 ? 0.3 * (1 - ramp(0, 0.9, boom)) : 0,
          time,
        );
        if (since > 0.25) caption(4);
      } else if (time < CUT.pose) {
        // Three programs leave the picture the traditional way.
        const since = time - CUT.stars;
        mood("#8fd0ff", "#3f8fe8");
        look([0, 1, 4], [0, 9, -6], 46);
        kings.forEach((king, i) => {
          const gone = Math.min(1, since / 0.9);
          const size = KING_SIZE * (1 - gone) ** 2;
          stand(king, (i - 1) * (1.5 + gone * 3.5), -4 - gone * 9, 0, Math.max(size, 0.001));
          king.group.position.y = 5 + gone * 9 + i * gone * 1.5;
          king.group.rotation.set(since * (9 + i), since * 4, since * (7 - i));
          king.group.visible = gone < 1;
          // Where each went, a glint: a plus sign of light, there and gone.
          const glint = Math.sin(Math.PI * ramp(0, 0.55, time - TWINKLE - i * 0.14));
          if (glint <= 0) return;
          const x = (i - 1) * 5,
            y = 14 + i * 1.5;
          for (let arm = 0; arm < 5; arm++) {
            const far = arm ? 0.55 * glint : 0;
            spot.set(
              x + (arm === 1 ? far : arm === 2 ? -far : 0),
              y + (arm === 3 ? far : arm === 4 ? -far : 0),
              -13,
            );
            stars.place(i * 5 + arm, spot, arm ? glint * 0.7 : glint * 1.2);
          }
        });
        if (since > 0.3) caption(5);
      } else {
        // The pose. Lulu, who was there, comes to have a look at it. Then the picture stops.
        const held = Math.min(time, CUT.freeze);
        const since = held - CUT.pose;
        const stopped = time - CUT.freeze;
        mood("#3a1466", "#f08a3c");
        stand(hero, 0, HERO_Z, 0);
        strike(hero, ramp(0, 0.25, since));
        const enter = 1 - (1 - ramp(0.5, 1.2, since)) ** 2;
        const skin = stand(lulu, 4.6 - enter * 2.9, HERO_Z + 0.3, -Math.PI / 2);
        if (enter < 1) {
          skin.leftLeg.rotation.x = Math.sin(since * 14) * 0.5;
          skin.rightLeg.rotation.x = -Math.sin(since * 14) * 0.5;
        }
        // She looks at him, then out at whoever is watching.
        skin.head.rotation.y = 1.25 * ramp(1.7, 2.0, since);
        skin.head.rotation.x = 0.08;
        look([0.55, 1.25, 6.6 - since * 0.12], [0.6, 1.3, HERO_Z], 46);
        rumble(held, since);
        if (stopped < 0) {
          if (since > 1.4) caption(6);
        } else {
          const slide = 1 - (1 - ramp(0, 0.45, stopped)) ** 3;
          show(arrow, -260 + slide * 190, -62);
          if (stopped > 1.1) show(said[7], 78, -72);
        }
      }

      const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / 180;
      sheet.scale.setScalar(pixel);
      camera.updateProjectionMatrix();
    };
  });
}
