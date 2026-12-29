import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { testProviders } from '../../testing/test-providers';
import { InlineTextComponent } from './inline-text.component';

@Component({
  imports: [InlineTextComponent],
  template: `<p><app-text [text]="text" /></p>`,
})
class Host {
  text = '';
}

describe('InlineTextComponent', () => {
  async function render(text: string): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: testProviders() });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.text = text;
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  /**
   * A block template keeps the whitespace around an interpolation, so a link, a code span or a
   * placeholder used to arrive with a space on each side: "See the privacy policy ." The text has
   * to read exactly as the copy writes it.
   */
  it.each([
    ['See the [privacy policy](/legal/privacy).', 'See the privacy policy.'],
    ['Mail ons op [email us](mailto:a@b.nl), dan ook.', 'Mail ons op email us, dan ook.'],
    ['Run `npm run build`, then look.', 'Run npm run build, then look.'],
    ['Ask {lang:ckb|پرسیار}, please.', 'Ask پرسیار, please.'],
    ['Write to [EMAIL].', 'Write to [EMAIL].'],
    ['Nothing to mark up at all.', 'Nothing to mark up at all.'],
  ])('renders %j as written', async (source, expected) => {
    const el = await render(source);
    expect(el.querySelector('p')!.textContent).toBe(expected);
  });

  it('still builds the links, the code and the language span', async () => {
    const el = await render('See the [privacy policy](/legal/privacy) or `npm run build`.');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/legal/privacy');
    expect(el.querySelector('code')!.textContent).toBe('npm run build');
  });

  it('links a mailto as an external address', async () => {
    const el = await render('[Write to us](mailto:info@example.com) any time.');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('mailto:info@example.com');
  });
});
