import { isCandidateElement } from '@/content/dom-candidates';
import {
  AssetInventoryBuilder,
  fileNameFromUrl,
  type AssetInventory,
} from '@/core/domain/assets/asset-inventory';

function extractCssUrls(value: string): string[] {
  const urls: string[] = [];
  const re = /url\(\s*("([^"]*)"|'([^']*)'|([^'")\s]+))\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value)) !== null) {
    const url = (match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (url && !url.startsWith('data:image/svg+xml')) urls.push(url);
    if (url && url.startsWith('data:image/svg+xml')) urls.push(url);
  }
  return urls;
}

function svgLabel(svg: SVGSVGElement): string {
  const aria = svg.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  const title = svg.querySelector('title')?.textContent?.trim();
  if (title) return title;
  const id = svg.id.trim();
  if (id) return id;
  return 'inline-svg';
}

function svgDimensions(svg: SVGSVGElement): { width: number | null; height: number | null } {
  const w = Number.parseFloat(svg.getAttribute('width') ?? '');
  const h = Number.parseFloat(svg.getAttribute('height') ?? '');
  const width = Number.isFinite(w) && w > 0 ? w : null;
  const height = Number.isFinite(h) && h > 0 ? h : null;
  if (width !== null || height !== null) return { width, height };
  try {
    const rect = svg.getBoundingClientRect();
    return {
      width: rect.width > 0 ? Math.round(rect.width) : null,
      height: rect.height > 0 ? Math.round(rect.height) : null,
    };
  } catch {
    return { width: null, height: null };
  }
}

export function scanAssetInventory(doc: Document): AssetInventory {
  const builder = new AssetInventoryBuilder();
  const view = doc.defaultView;
  if (view === null) return builder.build();
  const root = doc.documentElement;
  if (!root) return builder.build();

  const queue: Element[] = [root];
  while (queue.length > 0) {
    const element = queue.shift();
    if (!element) continue;
    if (!isCandidateElement(element)) continue;
    if (!builder.noteElementScanned()) {
      builder.markTruncated();
      break;
    }

    if (element instanceof HTMLImageElement) {
      const url = element.currentSrc || element.src;
      if (url) {
        builder.add({
          kind: 'image',
          name: fileNameFromUrl(url) || element.alt.trim() || 'image',
          url,
          width: element.naturalWidth || null,
          height: element.naturalHeight || null,
          context: element.alt.trim() ? `img alt: ${element.alt.trim()}` : 'img',
        });
      }
    }

    if (element instanceof SVGSVGElement) {
      const name = svgLabel(element);
      const dims = svgDimensions(element);
      builder.add({
        kind: 'svg',
        name,
        url: null,
        width: dims.width,
        height: dims.height,
        context: 'inline svg',
      });
    }

    const style = view.getComputedStyle(element);
    const bg = style.getPropertyValue('background-image').trim();
    if (bg && bg !== 'none') {
      for (const url of extractCssUrls(bg)) {
        builder.add({
          kind: 'background-image',
          name: fileNameFromUrl(url) || 'background-image',
          url,
          width: null,
          height: null,
          context: 'background-image',
        });
      }
    }

    for (let i = 0; i < element.children.length; i += 1) {
      const child = element.children.item(i);
      if (child) queue.push(child);
    }
  }

  return builder.build();
}
