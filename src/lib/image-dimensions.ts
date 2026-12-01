import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const sizeCache = new Map<string, { width: number; height: number } | null>();

/** Reads intrinsic width/height for static images under `public/` to prevent CLS. */
export async function getPublicImageDimensions(src: string): Promise<{ width: number; height: number } | null> {
  if (!src.startsWith('/') || src.startsWith('//')) return null;
  if (sizeCache.has(src)) return sizeCache.get(src) ?? null;

  const cleanPath = decodeURIComponent(src.split(/[?#]/)[0]).replace(/^\/+/, '');
  const fullPath = path.join(process.cwd(), 'public', cleanPath);

  if (!fs.existsSync(fullPath)) {
    sizeCache.set(src, null);
    return null;
  }

  try {
    const meta = await sharp(fullPath).metadata();
    const dims = meta.width && meta.height ? { width: meta.width, height: meta.height } : null;
    sizeCache.set(src, dims);
    return dims;
  } catch {
    sizeCache.set(src, null);
    return null;
  }
}
