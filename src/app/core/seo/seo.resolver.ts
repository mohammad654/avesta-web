import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, RedirectCommand, ResolveFn, Router } from '@angular/router';
import { CONTENT_LOADER, CONTENT_PROVIDER } from '../content/content-provider.token';
import { Page, Service } from '../content/content.models';
import { PageId, contentKeysForPage, isPageId } from '../content/content-keys';
import { isPublished } from '../content/slots';
import { SeoService } from './seo.service';

function pageIdFor(route: ActivatedRouteSnapshot): string {
  const doc = route.paramMap.get('doc');
  return doc ? `${route.data['idPrefix']}${doc}` : String(route.data['pageId'] ?? '');
}

function notFound(): RedirectCommand {
  const router = inject(Router);
  return new RedirectCommand(router.parseUrl('/404'), { skipLocationChange: true });
}

/** Loads a page's content (and the data its sections need), then writes its head tags. */
export const pageResolver: ResolveFn<Page | RedirectCommand> = async (route) => {
  const id = pageIdFor(route);
  if (!isPageId(id) || !isPublished(id)) return notFound();
  const loader = inject(CONTENT_LOADER);
  const content = inject(CONTENT_PROVIDER);
  const seo = inject(SeoService);
  await loader.ensure([`page:${id as PageId}`]);
  const page = content.page(id);
  // The id is in PAGE_IDS and its file has just been loaded, so this can only be a wiring fault:
  // a page listed in content-keys.ts with no loader line or no file in this language's folder.
  // Say which page, instead of handing `undefined` on and failing somewhere else.
  if (!page) throw new Error(`No content for page "${id}". Check content-loaders.ts and content/.`);
  await loader.ensure(contentKeysForPage(page));
  await seo.applyPage(page);
  return page;
};

/** Service detail pages share one component; content comes from services.json. */
export const serviceResolver: ResolveFn<Service | RedirectCommand> = async (route) => {
  const loader = inject(CONTENT_LOADER);
  const content = inject(CONTENT_PROVIDER);
  const seo = inject(SeoService);
  const redirect = notFound();
  await loader.ensure(['services', 'faq']);
  const item = content.service(route.paramMap.get('slug') ?? '');
  if (!item) return redirect;
  await seo.applyService(item);
  return item;
};
