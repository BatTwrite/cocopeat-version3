/** Smooth path through [x, y] points that never overshoots (monotone cubic). ends: speed at the first and the last point. */
export function track(pts, ends = [0, 0]) {
  const n = pts.length;
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? ends[0] : i === n - 1 ? ends[1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const k = (x - pts[i][0]) / h;
    const q = 1 - k;
    return (1 + 2 * k) * q * q * pts[i][1] + k * q * q * h * m[i] + k * k * (3 - 2 * k) * pts[i + 1][1] - k * k * q * h * m[i + 1];
  };
}

/** Deterministic random, so the film looks the same on every visit. */
export function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
