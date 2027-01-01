import slotsJson from '../../../../content/slots.json';

export type SlotFlags = Readonly<Record<string, { enabled: boolean }>>;

const SLOTS: SlotFlags = slotsJson.pages;

/** A page that is not in the slot list is always published. */
export function isPublished(id: string, slots: SlotFlags = SLOTS): boolean {
  return slots[id]?.enabled !== false;
}

/** The route parameters of the optional pages that are switched on, for prerendering. */
export function publishedSlugs(prefix: string, slots: SlotFlags = SLOTS): { doc: string }[] {
  return Object.keys(slots)
    .filter((id) => id.startsWith(prefix) && isPublished(id, slots))
    .map((id) => ({ doc: id.slice(prefix.length) }));
}

const key = (id: string) => `SLOT_${id.toUpperCase().replaceAll('-', '_')}`;

/**
 * Each switched-on page counts as a filled value `SLOT_<ID>`, so a link to it can carry
 * `"requires": "SLOT_<ID>"` like any other link that waits for the founder. `SLOT_ANY_COMPARE`
 * is filled while at least one comparison page is on, for the block that holds those links.
 */
export function slotValues(slots: SlotFlags = SLOTS): Record<string, string> {
  const on = Object.keys(slots).filter((id) => isPublished(id, slots));
  const values: Record<string, string> = Object.fromEntries(on.map((id) => [key(id), '-']));
  if (on.some((id) => id.startsWith('compare-'))) values['SLOT_ANY_COMPARE'] = '-';
  return values;
}
