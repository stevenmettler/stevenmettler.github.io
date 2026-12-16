/*
 * Ripple shapes.
 *
 * A shape is stored as a radial profile: its outline's distance from the
 * centre, sampled at PROFILE_SIZE evenly spaced angles and normalised so the
 * farthest point is 1. A ripple whose front is at radius r then sits at
 * distance r * profile(angle) in every direction, so it grows as a scaled
 * copy of the shape. Any outline, preset or hand-drawn, becomes a profile the
 * same way, by casting rays from its centre.
 */

export const PROFILE_SIZE = 180;

export type RippleProfile = Float32Array;

type Point = readonly [number, number];

/** Angles use canvas coordinates: 0 points right, positive turns clockwise (y down). */
function angleAt(i: number): number {
  return -Math.PI + (i / PROFILE_SIZE) * Math.PI * 2;
}

export function sampleProfile(profile: RippleProfile, angle: number): number {
  const f = ((angle + Math.PI) / (Math.PI * 2)) * PROFILE_SIZE;
  const i0 = Math.floor(f);
  const t = f - i0;
  const a = profile[((i0 % PROFILE_SIZE) + PROFILE_SIZE) % PROFILE_SIZE];
  const b = profile[(((i0 + 1) % PROFILE_SIZE) + PROFILE_SIZE) % PROFILE_SIZE];
  return a + (b - a) * t;
}

/** Area-weighted centroid of a closed polygon; falls back to the vertex mean for degenerate input. */
function centroid(points: readonly Point[]): Point {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(area) < 1e-9) {
    const n = points.length;
    return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * area), cy / (3 * area)];
}

/**
 * Turns a closed outline into a profile by casting a ray from its centroid at
 * each sample angle and keeping the farthest crossing. Shapes that fold back
 * on themselves are reduced to their outer envelope, which is what a ripple
 * front can show anyway. Returns null when the outline encloses no area.
 */
export function profileFromOutline(points: readonly Point[]): RippleProfile | null {
  if (points.length < 3) return null;
  const [cx, cy] = centroid(points);
  const profile = new Float32Array(PROFILE_SIZE);
  let max = 0;
  for (let i = 0; i < PROFILE_SIZE; i++) {
    const a = angleAt(i);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let far = 0;
    for (let j = 0; j < points.length; j++) {
      const [ax, ay] = points[j];
      const [bx, by] = points[(j + 1) % points.length];
      const ex = bx - ax;
      const ey = by - ay;
      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) < 1e-12) continue;
      const qx = ax - cx;
      const qy = ay - cy;
      const t = (qx * ey - qy * ex) / denom; // distance along the ray
      const u = (qx * dy - qy * dx) / denom; // position along the edge
      if (t > 0 && u >= 0 && u <= 1 && t > far) far = t;
    }
    profile[i] = far;
    if (far > max) max = far;
  }
  if (max === 0) return null;
  // Fill any angle the outline never crossed (centroid on an edge) from its neighbours.
  for (let i = 0; i < PROFILE_SIZE; i++) {
    if (profile[i] > 0) continue;
    let k = 1;
    while (k < PROFILE_SIZE && profile[(i + k) % PROFILE_SIZE] === 0) k++;
    profile[i] = profile[(i + k) % PROFILE_SIZE];
  }
  for (let i = 0; i < PROFILE_SIZE; i++) profile[i] /= max;
  // The smallest radius must stay visible, or part of the ripple collapses into the click point.
  for (let i = 0; i < PROFILE_SIZE; i++) profile[i] = Math.max(0.12, profile[i]);
  return profile;
}

function regularPolygon(sides: number, rotation: number): Point[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = rotation + (i / sides) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)] as const;
  });
}

function star(points: number, inner: number): Point[] {
  return Array.from({ length: points * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 1 : inner;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
}

function heart(): Point[] {
  return Array.from({ length: 120 }, (_, i) => {
    const t = (i / 120) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return [x, y] as const;
  });
}

function mustProfile(points: Point[]): RippleProfile {
  const profile = profileFromOutline(points);
  if (!profile) throw new Error("Preset ripple outline encloses no area");
  return profile;
}

export type PresetShape = { id: string; label: string; profile: RippleProfile };

export const PRESET_SHAPES: readonly PresetShape[] = [
  { id: "circle", label: "Circle", profile: new Float32Array(PROFILE_SIZE).fill(1) },
  { id: "square", label: "Square", profile: mustProfile(regularPolygon(4, Math.PI / 4)) },
  { id: "diamond", label: "Diamond", profile: mustProfile(regularPolygon(4, 0)) },
  { id: "triangle", label: "Triangle", profile: mustProfile(regularPolygon(3, -Math.PI / 2)) },
  { id: "hexagon", label: "Hexagon", profile: mustProfile(regularPolygon(6, 0)) },
  { id: "star", label: "Star", profile: mustProfile(star(5, 0.45)) },
  { id: "heart", label: "Heart", profile: mustProfile(heart()) },
];

/** SVG path for a profile, centred in a size x size box, for picker icons and previews. */
export function profilePath(profile: RippleProfile, size: number, inset = 2): string {
  const c = size / 2;
  const r = c - inset;
  let d = "";
  for (let i = 0; i < PROFILE_SIZE; i += 2) {
    const a = angleAt(i);
    const x = c + Math.cos(a) * profile[i] * r;
    const y = c + Math.sin(a) * profile[i] * r;
    d += `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d + "Z";
}

/* ---------------- saved custom shapes (this browser only) ---------------- */

export type SavedShape = { id: string; profile: RippleProfile };

export const MAX_SAVED_SHAPES = 8;
const STORAGE_KEY = "sm-ripple-shapes";
const EMPTY: readonly SavedShape[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; shapes: readonly SavedShape[] } | null = null;

function parse(raw: string | null): readonly SavedShape[] {
  if (raw === null) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) throw new Error("expected an array");
    return data.map((item, i) => {
      const { id, profile } = item as { id?: unknown; profile?: unknown };
      if (typeof id !== "string" || !Array.isArray(profile) || profile.length !== PROFILE_SIZE) {
        throw new Error(`entry ${i} is malformed`);
      }
      return { id, profile: Float32Array.from(profile as number[]) };
    });
  } catch (err) {
    // Keep the stored value untouched so nothing is lost; just don't use it.
    console.error(`Ignoring unreadable saved ripple shapes in localStorage["${STORAGE_KEY}"]:`, err);
    return EMPTY;
  }
}

export const savedShapesStore = {
  subscribe(onChange: () => void) {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) onChange();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): readonly SavedShape[] {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!cache || cache.raw !== raw) cache = { raw, shapes: parse(raw) };
    return cache.shapes;
  },
  getServerSnapshot(): readonly SavedShape[] {
    return EMPTY;
  },
  write(shapes: readonly SavedShape[]) {
    const raw = JSON.stringify(
      shapes.map((s) => ({ id: s.id, profile: Array.from(s.profile, (v) => Math.round(v * 1000) / 1000) })),
    );
    window.localStorage.setItem(STORAGE_KEY, raw);
    listeners.forEach((l) => l());
  },
};
