import { Seo } from '../content/content.models';

export interface Crumb {
  name: string;
  path: string;
}

/**
 * Home → optional parent → this page (`seo.breadcrumb`, else `fallbackName`). Empty on the home
 * page and on noindex pages (404). One source for the visible breadcrumb and the
 * BreadcrumbList JSON-LD, so the two never disagree. `homePath` is the home page of the
 * language being rendered (`/` in English, `/nl/` in Dutch). Pure.
 */
export function breadcrumbTrail(
  seo: Seo,
  homeLabel: string,
  fallbackName: string,
  homePath = '/',
): Crumb[] {
  if (seo.path === homePath || seo.noindex) return [];
  const trail: Crumb[] = [{ name: homeLabel, path: homePath }];
  if (seo.parent) trail.push(seo.parent);
  trail.push({ name: seo.breadcrumb ?? fallbackName, path: seo.path });
  return trail;
}
