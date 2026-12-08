import type { FocusEvent } from 'react';

/**
 * onFocus for amount fields: select the whole value so typing replaces it
 * ("62" → type "65", not "6265"). iOS places the caret after the focus
 * event, which undoes an immediate select(), so select again a moment later
 * unless the field has lost focus by then.
 */
export function selectAllOnFocus(e: FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  el.select();
  setTimeout(() => {
    if (document.activeElement === el) el.select();
  }, 60);
}
