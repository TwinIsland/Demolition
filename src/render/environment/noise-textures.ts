import * as THREE from "three";

/**
 * Lookup tables behind the weathering shaders' noise: smooth value noise, sampled a few times per
 * lattice cell, so that one filtered fetch replaces the four (or, in 3D, eight) hashes and the
 * interpolation of a procedural lookup. Everything is generated here, at start-up, from fixed seeds.
 *
 * Several texels per cell matter: the GPU blends texels with 8-bit weights, and a table with one
 * texel per lattice point would show those 256 steps wherever a cell covers much of the screen.
 */

/** Lattice cells per side of the 2D table; the noise repeats after this many. */
export const NOISE_TILE_CELLS = 256;
/** Lattice cells per side of the 3D table. */
export const NOISE_VOLUME_CELLS = 32;
/** Texels per lattice cell, along each axis, in both tables. */
export const NOISE_TEXELS = 4;
/** The cell-border table spans this many Voronoi cells and repeats after them. */
export const CELL_EDGE_CELLS = 32;
const CELL_EDGE_TEXELS = 16;
/** Border distances are stored up to this value; nothing in the shaders looks further. */
export const CELL_EDGE_RANGE = 0.5;

function randomBytes(count: number, seed: number) {
  const data = new Uint8Array(count);
  let state = seed >>> 0;
  for (let i = 0; i < count; i++) {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    data[i] = ((t ^ (t >>> 14)) >>> 0) >>> 24;
  }
  return data;
}

const smooth = (f: number) => f * f * (3 - 2 * f);

/** Smooth 2D value noise on a wrapping lattice of `cells` cells, `texels` samples to the cell. */
export function noiseTileData(cells = NOISE_TILE_CELLS, texels = NOISE_TEXELS, seed = 0x2f6e2b1) {
  const lattice = randomBytes(cells * cells, seed),
    size = cells * texels,
    data = new Uint8Array(size * size);
  const weights = Array.from({ length: texels }, (_, step) => smooth(step / texels));
  for (let y = 0; y < size; y++) {
    const y0 = Math.floor(y / texels) * cells,
      y1 = ((Math.floor(y / texels) + 1) % cells) * cells,
      fy = weights[y % texels];
    for (let x = 0; x < size; x++) {
      const x0 = Math.floor(x / texels),
        x1 = (x0 + 1) % cells,
        fx = weights[x % texels];
      const near = lattice[y0 + x0] + (lattice[y0 + x1] - lattice[y0 + x0]) * fx,
        far = lattice[y1 + x0] + (lattice[y1 + x1] - lattice[y1 + x0]) * fx;
      data[y * size + x] = Math.round(near + (far - near) * fy);
    }
  }
  return { data, size };
}

/** The same in 3D. */
export function noiseVolumeData(cells = NOISE_VOLUME_CELLS, texels = NOISE_TEXELS, seed = 0x9e3779b9) {
  const lattice = randomBytes(cells ** 3, seed),
    size = cells * texels,
    data = new Uint8Array(size ** 3);
  const weights = Array.from({ length: texels }, (_, step) => smooth(step / texels));
  // Interpolate along x once per lattice row, then along y and z from those rows.
  const rows = new Float32Array(cells * cells * size);
  for (let row = 0; row < cells * cells; row++)
    for (let x = 0; x < size; x++) {
      const x0 = Math.floor(x / texels),
        a = lattice[row * cells + x0],
        b = lattice[row * cells + ((x0 + 1) % cells)];
      rows[row * size + x] = a + (b - a) * weights[x % texels];
    }
  let out = 0;
  for (let z = 0; z < size; z++) {
    const z0 = Math.floor(z / texels),
      z1 = (z0 + 1) % cells,
      fz = weights[z % texels];
    for (let y = 0; y < size; y++) {
      const y0 = Math.floor(y / texels),
        y1 = (y0 + 1) % cells,
        fy = weights[y % texels];
      const r00 = (z0 * cells + y0) * size,
        r01 = (z0 * cells + y1) * size,
        r10 = (z1 * cells + y0) * size,
        r11 = (z1 * cells + y1) * size;
      for (let x = 0; x < size; x++) {
        const near = rows[r00 + x] + (rows[r01 + x] - rows[r00 + x]) * fy,
          far = rows[r10 + x] + (rows[r11 + x] - rows[r10 + x]) * fy;
        data[out++] = Math.round(near + (far - near) * fz);
      }
    }
  }
  return { data, size };
}

/**
 * Distance to the nearest Voronoi cell border on a grid of `CELL_EDGE_CELLS` cells that wraps,
 * the same construction as `wxVoronoiEdge` in the shader it replaces.
 */
export function cellEdgeData(cells = CELL_EDGE_CELLS, texels = CELL_EDGE_TEXELS, seed = 0x51ed270b) {
  const size = cells * texels;
  const points = randomBytes(cells * cells * 2, seed);
  const pointX = new Float32Array(cells * cells),
    pointZ = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    pointX[i] = points[i * 2] / 256;
    pointZ[i] = points[i * 2 + 1] / 256;
  }
  const wrap = (value: number) => ((value % cells) + cells) % cells;
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    const cellZ = Math.floor(y / texels),
      fz = (y + 0.5) / texels - cellZ;
    for (let x = 0; x < size; x++) {
      const cellX = Math.floor(x / texels),
        fx = (x + 0.5) / texels - cellX;
      let best = 8,
        nearX = 0,
        nearZ = 0,
        offsetX = 0,
        offsetZ = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cell = wrap(cellZ + j) * cells + wrap(cellX + i);
          const rx = i + pointX[cell] - fx,
            rz = j + pointZ[cell] - fz,
            d = rx * rx + rz * rz;
          if (d < best) {
            best = d;
            nearX = rx;
            nearZ = rz;
            offsetX = i;
            offsetZ = j;
          }
        }
      let edge = 8;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const cell = wrap(cellZ + offsetZ + j) * cells + wrap(cellX + offsetX + i);
          const rx = offsetX + i + pointX[cell] - fx,
            rz = offsetZ + j + pointZ[cell] - fz;
          const bx = rx - nearX,
            bz = rz - nearZ,
            length = bx * bx + bz * bz;
          if (length > 0.0001)
            edge = Math.min(edge, (0.5 * (nearX + rx) * bx + 0.5 * (nearZ + rz) * bz) / Math.sqrt(length));
        }
      data[y * size + x] = Math.round(Math.min(1, Math.max(0, edge / CELL_EDGE_RANGE)) * 255);
    }
  }
  return { data, size };
}

export interface NoiseTextures {
  tile: THREE.DataTexture;
  volume: THREE.Data3DTexture;
  cellEdge: THREE.DataTexture;
  dispose(): void;
}

/**
 * `mipmaps` for the noise tables: far away, where a pixel covers several cells, the noise then
 * settles on its mean instead of shimmering, and fetches stay within a few cache lines.
 */
function tiling<T extends THREE.Texture>(texture: T, mipmaps: boolean) {
  texture.format = THREE.RedFormat;
  texture.type = THREE.UnsignedByteType;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.generateMipmaps = mipmaps;
  texture.unpackAlignment = 1;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createNoiseTextures(): NoiseTextures {
  const flat = noiseTileData(),
    solid = noiseVolumeData();
  const tile = tiling(new THREE.DataTexture(flat.data, flat.size, flat.size), true);
  tile.anisotropy = 4;
  const volume = tiling(new THREE.Data3DTexture(solid.data, solid.size, solid.size, solid.size), true);
  volume.wrapR = THREE.RepeatWrapping;
  const edge = cellEdgeData();
  const cellEdge = tiling(new THREE.DataTexture(edge.data, edge.size, edge.size), false);
  return {
    tile,
    volume,
    cellEdge,
    dispose() {
      tile.dispose();
      volume.dispose();
      cellEdge.dispose();
    },
  };
}
