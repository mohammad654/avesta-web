import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { testProviders } from '../../testing/test-providers';
import { CodeBlockComponent } from './code-block.component';

describe('CodeBlockComponent', () => {
  async function render(code: string) {
    TestBed.configureTestingModule({ providers: testProviders() });
    const fixture = TestBed.createComponent(CodeBlockComponent);
    fixture.componentRef.setInput('code', code);
    await fixture.whenStable();
    return fixture;
  }

  function stubClipboard(): string[] {
    const written: string[] = [];
    const view = TestBed.inject(DOCUMENT).defaultView!;
    Object.defineProperty(view.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (value: string) => {
          written.push(value);
          return Promise.resolve();
        },
      },
    });
    return written;
  }

  it('splits each line into code and its trailing comment', async () => {
    const fixture = await render('avesta scan . # run the scan\navesta report\n');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('code')!.textContent).toContain('avesta scan .');
    expect(Array.from(el.querySelectorAll('.code__comment')).map((s) => s.textContent)).toEqual([
      ' # run the scan',
    ]);
  });

  it('cancels the "Copied" timer when the component is destroyed', async () => {
    const fixture = await render('avesta scan .');
    const written = stubClipboard();
    // Angular's own scheduler also sets timers, so the reset timer is picked out by its delay.
    const scheduled: unknown[] = [];
    const cleared: unknown[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      ms?: number,
      ...rest: unknown[]
    ) => {
      const handle = setTimeoutOriginal(handler, ms, ...rest);
      if (ms === 2000) scheduled.push(handle);
      return handle;
    }) as typeof setTimeout);
    vi.spyOn(globalThis, 'clearTimeout').mockImplementation(((handle: unknown) => {
      cleared.push(handle);
      clearTimeoutOriginal(handle as ReturnType<typeof setTimeout>);
    }) as typeof clearTimeout);
    try {
      (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
      await Promise.resolve();
      expect(written, 'the code reached the clipboard').toEqual(['avesta scan .']);
      expect(scheduled.length, 'copy() schedules the reset timer').toBe(1);

      fixture.destroy();
      expect(cleared, 'the reset timer is cancelled on destroy').toContain(scheduled[0]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

const setTimeoutOriginal = globalThis.setTimeout;
const clearTimeoutOriginal = globalThis.clearTimeout;
