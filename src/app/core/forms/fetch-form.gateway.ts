import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { hasPlaceholder } from '../content/placeholders';
import { APP_LOCALE } from '../i18n/locale';
import { FormGateway, FormKind } from './form-gateway';

/** A hung endpoint must not leave the Send button saying "Sending…" for ever. */
export const FORM_TIMEOUT_MS = 15_000;

/**
 * POSTs JSON to the form service in site.json — Web3Forms, which turns a post into an e-mail, so
 * the site needs no backend of its own. `access_key` is public by design: it only says which
 * inbox to deliver to, and the service accepts it from the site's own origin alone.
 *
 * While that key is an unfilled placeholder the gateway is **not configured**: a form reads that
 * and offers the address instead, rather than taking a message nothing would carry.
 */
@Injectable({ providedIn: 'root' })
export class FetchFormGateway implements FormGateway {
  private readonly site = inject(CONTENT_PROVIDER).site();
  private readonly locale = inject(APP_LOCALE);
  private readonly win = inject(DOCUMENT).defaultView;
  readonly configured =
    !hasPlaceholder(this.site.formEndpoint) && !hasPlaceholder(this.site.formKey);

  async send(kind: FormKind, payload: Record<string, unknown>): Promise<void> {
    if (!this.configured || !this.win) {
      throw new Error('Form endpoint is not configured ([WEB3FORMS_KEY] in site.json).');
    }
    const response = await this.win.fetch(this.site.formEndpoint, {
      method: 'POST',
      // The form service is a third party: it never receives a cookie of this site.
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      // The key and the language are written here, so no form can forget either.
      body: JSON.stringify({
        access_key: this.site.formKey,
        form: kind,
        lang: this.locale,
        ...payload,
      }),
      signal: AbortSignal.timeout(FORM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Form endpoint answered ${response.status}`);
  }
}
