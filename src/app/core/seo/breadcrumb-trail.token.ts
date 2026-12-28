import { InjectionToken, Signal, inject } from '@angular/core';
import { Crumb } from './breadcrumb-trail';
import { SeoService } from './seo.service';

/**
 * The current page's breadcrumb trail, read-only (brief 12A.3: a component depends on what it
 * needs, not on a class). `SeoService` sets it while it writes the head tags, but the breadcrumb
 * component only reads it, so it asks for the trail and not for the service that writes `<head>`.
 * A test supplies a trail directly.
 */
export const BREADCRUMB_TRAIL = new InjectionToken<Signal<readonly Crumb[]>>('BREADCRUMB_TRAIL', {
  providedIn: 'root',
  factory: () => inject(SeoService).trail,
});
