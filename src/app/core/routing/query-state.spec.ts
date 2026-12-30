import { ChangeDetectionStrategy, Component, Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router, provideRouter } from '@angular/router';
import { injectQueryState } from './query-state';

/** A feature whose one filter is mirrored in the URL, like the sample report and the explorer. */
@Component({
  selector: 'app-query-state-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class Host {
  readonly sev = signal<string | null>(null);
  readonly restored: Params[] = [];
  readonly ready: Signal<boolean> = injectQueryState(
    () => ({ sev: this.sev() }),
    (params) => {
      this.restored.push(params);
      this.sev.set((params['sev'] as string | undefined) ?? null);
    },
  );
}

async function render(queryParams: Params, beforeHydration?: (host: Host) => void) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParams } } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(Host);
  // Whatever happens here happens between the prerendered markup appearing and hydration
  // finishing: with event replay a click lands in exactly this window.
  beforeHydration?.(fixture.componentInstance);
  await fixture.whenStable();
  await fixture.whenStable();
  return { host: fixture.componentInstance, navigate };
}

describe('injectQueryState', () => {
  it('applies the query params once the prerendered markup has hydrated', async () => {
    const { host, navigate } = await render({ sev: 'high' });
    expect(host.restored).toEqual([{ sev: 'high' }]);
    expect(host.sev()).toBe('high');
    expect(host.ready()).toBe(true);
    expect(navigate, 'the state already matches the URL').not.toHaveBeenCalled();
  });

  it('keeps a change made before hydration finished and puts it in the URL', async () => {
    const { host, navigate } = await render({}, (h) => h.sev.set('high'));
    expect(host.sev(), 'a replayed click must not be undone by the restore').toBe('high');
    expect(host.restored, 'nothing to restore: the visitor has already chosen').toEqual([]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0]![1]).toMatchObject({ queryParams: { sev: 'high' } });
  });

  it('still restores the URL when the visitor has touched nothing', async () => {
    const { host } = await render({ sev: 'low' }, () => undefined);
    expect(host.sev()).toBe('low');
  });
});
