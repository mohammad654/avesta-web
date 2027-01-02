import { TestBed } from '@angular/core/testing';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { APP_LOCALE } from '../i18n/locale';
import { FakeContentProvider } from '../../testing/fake-content.provider';
import { FORM_TIMEOUT_MS, FetchFormGateway } from './fetch-form.gateway';

/** A site that can send: the endpoint is filled in. */
class EndpointContent extends FakeContentProvider {
  override site() {
    return { ...super.site(), formEndpoint: '/api/contact' };
  }
}

/** An endpoint still left as a token is not a send path. */
class PlaceholderContent extends FakeContentProvider {
  override site() {
    return { ...super.site(), formEndpoint: '[FORM_ENDPOINT]' };
  }
}

function gatewayWith(content: FakeContentProvider, locale: 'en' | 'nl' = 'en'): FetchFormGateway {
  TestBed.configureTestingModule({
    providers: [
      { provide: CONTENT_PROVIDER, useValue: content },
      { provide: APP_LOCALE, useValue: locale },
    ],
  });
  return TestBed.inject(FetchFormGateway);
}

describe('FetchFormGateway', () => {
  afterEach(() => vi.unstubAllGlobals());

  // The form reads this and offers the address instead of sending.
  it('reports that it is not configured while the endpoint is a placeholder', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const gateway = gatewayWith(new PlaceholderContent());
    expect(gateway.configured).toBe(false);
    await expect(gateway.send('contact', {})).rejects.toThrow(/not configured/);
    expect(fetch, 'and nothing is posted').not.toHaveBeenCalled();
  });

  it('POSTs JSON with the form kind, the page language and no cookies', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);
    const gateway = gatewayWith(new EndpointContent(), 'nl');
    expect(gateway.configured).toBe(true);
    await gateway.send('contact', { name: 'Ada', message: 'Hallo' });
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/contact');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toEqual({
      form: 'contact',
      lang: 'nl',
      name: 'Ada',
      message: 'Hallo',
    });
  });

  // 400, 429 and 500 are the answers the form service really gives: each one must reject, so the
  // form shows its error message instead of a success it cannot stand behind.
  it.each([400, 429, 500])('rejects when the endpoint answers %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }));
    await expect(gatewayWith(new EndpointContent()).send('cra-result', {})).rejects.toThrow(
      String(status),
    );
  });

  it('rejects when there is no network at all', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(gatewayWith(new EndpointContent()).send('contact', {})).rejects.toThrow(
      /Failed to fetch/,
    );
  });

  it('gives the endpoint a deadline, so Send cannot spin for ever', async () => {
    const fetch = vi.fn((_url: string, init: RequestInit) => {
      expect(init.signal, 'every post carries an abort signal').toBeInstanceOf(AbortSignal);
      expect(init.signal!.aborted, 'and it has not fired yet').toBe(false);
      // What the browser throws once AbortSignal.timeout(FORM_TIMEOUT_MS) fires.
      return Promise.reject(new DOMException('signal timed out', 'TimeoutError'));
    });
    vi.stubGlobal('fetch', fetch);
    expect(FORM_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
    await expect(gatewayWith(new EndpointContent()).send('contact', {})).rejects.toThrow(
      /timed out/,
    );
  });
});
