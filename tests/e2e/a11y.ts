/**
 * Helpers shared by `a11y.spec.ts` (the sweeps over every route) and `a11y-interaction.spec.ts`
 * (keyboard, zoom, motion). Phase `a11y` of the go-live run: WCAG 2.2 AA.
 */
import type { Page } from '@playwright/test';
import { publishedRoutes } from './routes';

/** WCAG 2.0/2.1/2.2 A + AA, plus Deque's best-practice rules (landmarks, heading order). */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/**
 * Every published route in every language, plus the three 404 pages, which are `noindex` and so are
 * not in the sitemap. `/404.html` is the same document under the host's error-page name.
 */
export const A11Y_ROUTES = [...publishedRoutes(), '/404', '/nl/404', '/ar/404'];

/** Load a page and hydrate everything that defers until it nears the viewport. */
export async function openFully(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.mouse.wheel(0, 20000);
  await page.waitForTimeout(400);
}

/** One line per axe result, short enough to read in a failure message. */
export function axeLines(
  results: { id: string; impact?: string | null; nodes: { target: unknown[] }[] }[],
) {
  return results.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 3)
        .join(', ')}`,
  );
}

interface ReviewRule {
  id: string;
  impact?: string | null;
  nodes: { target: unknown[]; any: { data?: unknown }[] }[];
}

const keyOf = (node: ReviewRule['nodes'][number]): string =>
  node.any
    .map((check) => (check.data as { messageKey?: string } | undefined)?.messageKey ?? '')
    .find(Boolean) ?? '';

/**
 * axe's "needs review" list, minus the contrast cases this suite measures itself, in the same
 * run, on the same page. axe gives up on an element whose background carries an image ("could not
 * be determined due to a background image" — the site's one decorative texture), on one whose
 * label is a single character ("content is too short to determine if it is actual text") and on
 * one that sits over an image node (the readiness score inside its ring): `contrastFailures`
 * measures all three, the texture against its own darkest and lightest pixel. It also gives up
 * when it thinks another box or a pseudo-element may lie behind the text (`bgOverlap`,
 * `pseudoContent`): those are measured here against the pixels actually painted behind them, and
 * are dropped only when they pass. Every other review item is reported, contrast included.
 */
export async function reviewLines(page: Page, incomplete: ReviewRule[]) {
  const left: ReviewRule[] = [];
  for (const rule of incomplete) {
    const nodes: ReviewRule['nodes'] = [];
    for (const node of rule.nodes) {
      if (rule.id === 'color-contrast') {
        const key = keyOf(node);
        if (['bgImage', 'shortTextContent', 'imgNode'].includes(key)) continue;
        if (
          ['bgOverlap', 'pseudoContent'].includes(key) &&
          (await passesOnPaintedPixels(page, node.target.join(' ')))
        ) {
          continue;
        }
      }
      nodes.push(node);
    }
    if (nodes.length) left.push({ ...rule, nodes });
  }
  return axeLines(left);
}

/**
 * WCAG 1.4.3 for one element, from the screen itself: the glyphs are made transparent, the boxes
 * the text occupies are photographed, and the text colour is compared with the worst pixel found
 * there. False when something lies on top of the text or when any pixel is under the ratio.
 */
async function passesOnPaintedPixels(page: Page, selector: string): Promise<boolean> {
  const element = page.locator(selector).first();
  await element.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const text = await element.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const boxes = [...range.getClientRects()]
      .filter((r) => r.width >= 1 && r.height >= 1)
      .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    const covered = boxes.some((b) => {
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return !top || !(el === top || el.contains(top));
    });
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    return { boxes, covered, color: style.color, need: large ? 3 : 4.5 };
  });
  if (text.covered || !text.boxes.length) return false;

  const hidden = await page.addStyleTag({
    content: `${selector}, ${selector} * {
      -webkit-text-fill-color: transparent !important;
      text-shadow: none !important;
      text-decoration-color: transparent !important;
      transition: none !important;
    }`,
  });
  const shots: string[] = [];
  for (const clip of text.boxes) {
    shots.push((await page.screenshot({ clip, animations: 'disabled' })).toString('base64'));
  }
  await hidden.evaluate((style) => (style as Element).remove());

  return page.evaluate(
    async ({ shots, color, need }) => {
      const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
      const lum = (rgb: number[]) => {
        const [x = 0, y = 0, z = 0] = rgb.map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * x + 0.7152 * y + 0.0722 * z;
      };
      for (const shot of shots) {
        const bytes = Uint8Array.from(atob(shot), (ch) => ch.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);
        for (let i = 0; i < data.length; i += 4) {
          const back = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
          const front = [r, g, b].map((v, n) => v * a + (back[n] ?? 0) * (1 - a));
          const [hi, lo] = [lum(front), lum(back)].sort((p, q) => q - p) as [number, number];
          if ((hi + 0.05) / (lo + 0.05) + 0.005 < need) return false;
        }
      }
      return true;
    },
    { shots, color: text.color, need: text.need },
  );
}

/**
 * Contrast of every element that renders its own text, measured in the browser from the computed
 * styles. It complements axe rather than repeating it: axe skips an element whose background it
 * cannot resolve (a gradient or an image) and every element inside `aria-hidden`, but WCAG 1.4.3
 * covers all visible text. Semi-transparent colours are composited down the ancestor chain, so a
 * `rgb(... / 16%)` rule is measured as it is painted.
 *
 * Returns one string per failing element: ratio, required ratio, selector, colours and a snippet.
 */
export async function contrastFailures(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    interface Rgba {
      r: number;
      g: number;
      b: number;
      a: number;
    }
    const parse = (value: string): Rgba => {
      const n = (value.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number);
      return { r: n[0] ?? 0, g: n[1] ?? 0, b: n[2] ?? 0, a: n.length > 3 ? (n[3] ?? 1) : 1 };
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const lum = ({ r, g, b }: Rgba): number => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (x: Rgba, y: Rgba): number => {
      const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p) as [number, number];
      return (a + 0.05) / (b + 0.05);
    };
    const hex = ({ r, g, b }: Rgba) =>
      '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

    /**
     * The background an element is painted on: colours composited up to the first opaque one,
     * and every background image on the way, in paint order (bottom first).
     */
    const background = (el: Element): { color: Rgba; images: string[] } => {
      let acc: Rgba = { r: 0, g: 0, b: 0, a: 0 };
      const images: string[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage !== 'none') images.unshift(style.backgroundImage);
        const own = parse(style.backgroundColor);
        if (own.a === 0) continue;
        acc = acc.a === 0 ? own : over(acc, own);
        if (acc.a >= 1) return { color: acc, images };
      }
      const root = parse(getComputedStyle(document.documentElement).backgroundColor);
      const white: Rgba = { r: 255, g: 255, b: 255, a: 1 };
      return {
        color: acc.a === 0 ? (root.a > 0 ? root : white) : over(acc, white),
        images,
      };
    };

    /**
     * The lightest and the darkest colour a background image actually paints over `base`, read
     * from the image's own pixels. This is what axe cannot do: it gives up with "could not be
     * determined due to a background image", and the texture then goes unchecked. Scaling and
     * repeating only interpolate between pixels that are already there, so the extremes hold at
     * any `background-size`.
     */
    const extremes = new Map<string, Rgba[]>();
    const imageExtremes = async (value: string, base: Rgba): Promise<Rgba[]> => {
      const key = `${value}|${base.r},${base.g},${base.b}`;
      const cached = extremes.get(key);
      if (cached) return cached;
      // A data URI holds quotes, commas and brackets, so the value is peeled rather than matched.
      const trimmed = value.trim();
      if (!trimmed.startsWith('url(') || !trimmed.endsWith(')')) {
        throw new Error(`background image that is not one url(): ${trimmed.slice(0, 60)}`);
      }
      const url = trimmed.slice(4, -1).replace(/^["']|["']$/g, '');
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 1;
      const h = img.naturalHeight || 1;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, w, h);
      const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 20000))) * 4;
      let dark = over({ r: 0, g: 0, b: 0, a: 0 }, base);
      let light = dark;
      for (let i = 0; i < data.length; i += step) {
        const px = over(
          {
            r: data[i] ?? 0,
            g: data[i + 1] ?? 0,
            b: data[i + 2] ?? 0,
            a: (data[i + 3] ?? 0) / 255,
          },
          base,
        );
        if (lum(px) < lum(dark)) dark = px;
        if (lum(px) > lum(light)) light = px;
      }
      const result = [dark, light];
      extremes.set(key, result);
      return result;
    };

    const where = (el: Element): string => {
      const id = el.id ? `#${el.id}` : '';
      const cls = [...el.classList]
        .slice(0, 2)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };

    const out: string[] = [];
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      const text = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim();
      if (!text) continue;
      if (!el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      // Visually-hidden text (1x1 clipped) is for screen readers; it is not visible text.
      if (box.width <= 1 || box.height <= 1) continue;
      const style = getComputedStyle(el);
      const size = parseFloat(style.fontSize);
      const weight = Number(style.fontWeight) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const need = large ? 3 : 4.5;
      const bg = background(el);
      let worst = bg.color;
      for (const image of bg.images) {
        for (const candidate of await imageExtremes(image, worst)) {
          if (
            ratio(over(parse(style.color), candidate), candidate) <
            ratio(over(parse(style.color), worst), worst)
          ) {
            worst = candidate;
          }
        }
      }
      const fg = over(parse(style.color), worst);
      const got = ratio(fg, worst);
      if (got + 0.005 >= need) continue;
      out.push(
        `${got.toFixed(2)}:1 < ${need}:1 ${where(el)} ${hex(fg)} on ${hex(worst)}` +
          `${bg.images.length ? ' (worst pixel of a background image)' : ''} ${size}px/${weight} "${text.slice(0, 40)}"`,
      );
    }
    return [...new Set(out)];
  });
}

/**
 * The accessible name of every control and landmark, read from Playwright's accessibility tree
 * (real accname computation, not a guess from the markup).
 */
export async function ariaTree(page: Page): Promise<string> {
  return page.locator('body').ariaSnapshot();
}

/** Roles that must never appear without an accessible name. */
export const MUST_BE_NAMED =
  /^\s*- (button|link|checkbox|radio|textbox|combobox|tab|navigation|img|dialog|radiogroup|region)\s*:?\s*$/;
