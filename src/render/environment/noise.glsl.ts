import { NOISE_TEXELS, NOISE_TILE_CELLS, NOISE_VOLUME_CELLS } from "./noise-textures";

/**
 * Noise for the weathering and wetness shaders. All names carry the `wx` prefix. The smooth noise
 * reads the lattice tables of `noise-textures.ts`, which the shader's owner binds to
 * `wxNoiseTile` and `wxNoiseVolume`; the hashes stay procedural.
 */
export const NOISE_GLSL = /* glsl */ `
uniform sampler2D wxNoiseTile;
uniform highp sampler3D wxNoiseVolume;
#define WX_NOISE_TILE_STEP ${(1 / NOISE_TILE_CELLS).toFixed(10)}
#define WX_NOISE_TILE_HALF ${(0.5 / (NOISE_TILE_CELLS * NOISE_TEXELS)).toFixed(10)}
#define WX_NOISE_VOLUME_STEP ${(1 / NOISE_VOLUME_CELLS).toFixed(10)}
#define WX_NOISE_VOLUME_HALF ${(0.5 / (NOISE_VOLUME_CELLS * NOISE_TEXELS)).toFixed(10)}
float wxHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 wxHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// Smooth value noise, read from tables that hold it ready-interpolated: a lattice point sits at
// the centre of every WX_NOISE_TEXELS-th texel.
float wxNoise(vec2 p) {
  return texture(wxNoiseTile, p * WX_NOISE_TILE_STEP + WX_NOISE_TILE_HALF).r;
}
float wxNoise3(vec3 p) {
  return texture(wxNoiseVolume, p * WX_NOISE_VOLUME_STEP + WX_NOISE_VOLUME_HALF).r;
}
// The hashed original. A table is piecewise linear, which shows once a surface is a mirror and
// its slope is taken from the noise: open water uses this one.
float wxNoiseExact(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x),
             mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wxFbm(vec2 p) {
  float sum = 0.0, weight = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += weight * wxNoise(p);
    p = p * 2.03 + 17.1;
    weight *= 0.5;
  }
  return sum / 0.9375;
}
float wxFbm3(vec3 p) {
  float sum = 0.0, weight = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += weight * wxNoise3(p);
    p = p * 2.03 + 11.7;
    weight *= 0.5;
  }
  return sum / 0.875;
}
/** Distance to the nearest Voronoi cell border. */
float wxVoronoiEdge(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  vec2 nearest = vec2(0.0), nearestOffset = vec2(0.0);
  float best = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 r = o + wxHash2(cell + o) - f;
      float d = dot(r, r);
      if (d < best) { best = d; nearest = r; nearestOffset = o; }
    }
  float edge = 8.0;
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
      vec2 o = nearestOffset + vec2(float(i), float(j));
      vec2 r = o + wxHash2(cell + o) - f;
      vec2 between = r - nearest;
      if (dot(between, between) > 0.0001)
        edge = min(edge, dot(0.5 * (nearest + r), normalize(between)));
    }
  return edge;
}
`;
