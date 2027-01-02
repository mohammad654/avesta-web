import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { hasPlaceholder } from '../content/placeholders';
import { APP_LOCALE } from '../i18n/locale';
import { FormGateway, FormKind } from './form-gateway';

/** A hung endpoint must not leave the Send button saying "Sending…" for ever. */
export const FORM_TIMEOUT_MS = 15_000;

/**
 * POSTs JSON to this site's own endpoint (`formEndpoint` in site.json, served by
 * functions/api/contact.ts), which sends the e-mails. Nothing secret is in the front end.
 *
 * While the endpoint is an unfilled placeholder the gateway is **not configured**: a form reads
 * that and offers the address instead, rather than taking a message nothing would carry.
 */
@Injectable({ providedIn: 'root' })
export class FetchFormGateway implements FormGateway {
  private readonly site = inject(CONTENT_PROVIDER).site();
  private readonly locale = inject(APP_LOCALE);
  private readonly win = inject(DOCUMENT).defaultView;
  readonly configured = !hasPlaceholder(this.site.formEndpoint);

  async send(kind: FormKind, payload: Record<string, unknown>): Promise<void> {
    if (!this.configured || !this.win) {
      throw new Error('Form endpoint is not configured (formEndpoint in site.json).');
    }
    const response = await this.win.fetch(this.site.formEndpoint, {
      method: 'POST',
      // The endpoint needs no cookie, so none is sent.
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      // The form kind and the language are written here, so no form can forget either.
      body: JSON.stringify({
        form: kind,
        lang: this.locale,
        ...payload,
      }),
      signal: AbortSignal.timeout(FORM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Form endpoint answered ${response.status}`);
  }
}
