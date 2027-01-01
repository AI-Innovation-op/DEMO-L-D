/**
 * Portable public asset path resolver for Vite builds.
 * Automatically honors `import.meta.env.BASE_URL` ('/', './', or '/DEMO-L-D/')
 * so sprites, portraits, audio tracks, and .glb manifests load cleanly across
 * localhost, Vercel, Netlify, GitHub Pages, itch.io HTML5 ZIP, and desktop shells.
 */
export function getRuntimeBaseUrl(): string {
  try {
    const raw = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
    if (!raw || raw === '/') return '/';
    if (raw === '.' || raw === './') return './';
    return raw.endsWith('/') ? raw : `${raw}/`;
  } catch {
    return '/';
  }
}

export function resolvePublicAssetUrl(assetPath: string, baseOverride?: string): string {
  if (!assetPath) return assetPath;
  if (/^(https?:|data:|blob:)/i.test(assetPath)) return assetPath;

  const base = baseOverride !== undefined ? baseOverride : getRuntimeBaseUrl();
  const cleanRel = assetPath.replace(/^\.?\//, '').replace(/^\/+/, '');

  if (base === './' || base === '.') {
    return `./${cleanRel}`;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${cleanRel}`;
}
