import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { hasPlaceholder } from '../content/placeholders';
import { APP_LOCALE } from '../i18n/locale';
import { FormGateway, FormKind } from './form-gateway';

/** A hung endpoint must not leave the Send button saying "Sending…" for ever. */
export const FORM_TIMEOUT_MS = 15_000;

/** POSTs JSON to the form endpoint from site.json. Fails clearly while it is a placeholder. */
@Injectable({ providedIn: 'root' })
export class FetchFormGateway implements FormGateway {
  private readonly endpoint = inject(CONTENT_PROVIDER).site().formEndpoint;
  private readonly locale = inject(APP_LOCALE);
  private readonly win = inject(DOCUMENT).defaultView;
  readonly configured = !hasPlaceholder(this.endpoint);

  async send(kind: FormKind, payload: Record<string, unknown>): Promise<void> {
    if (!this.configured || !this.win) {
      throw new Error('Form endpoint is not configured ([FORM_ENDPOINT] in site.json).');
    }
    const response = await this.win.fetch(this.endpoint, {
      method: 'POST',
      // The form service is a third party: it never receives a cookie of this site.
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      // The language is written here, so no form can forget to say which site it came from.
      body: JSON.stringify({ form: kind, lang: this.locale, ...payload }),
      signal: AbortSignal.timeout(FORM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Form endpoint answered ${response.status}`);
  }
}
