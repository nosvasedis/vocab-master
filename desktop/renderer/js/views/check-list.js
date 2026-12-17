/* Lingo's check (Worksheets Steps 2 and 3): a list of keyed lines, patched in place. */

/**
 * Bring the check list up to date without redrawing it: a line that stays keeps its element (its words change in
 * place, no animation), a new line slides in, a line that went away is removed. Typing in a field then only
 * touches the one line whose number changed, so the card never flashes.
 */
export function patchChecks(host, items) {
  const have = new Map([...host.children].map((li) => [li.dataset.key, li]));
  let prev = null;
  for (const it of items) {
    let li = have.get(it.key);
    have.delete(it.key);
    if (!li) {
      li = document.createElement("li");
      li.dataset.key = it.key;
    } else li.classList.add("wc-kept");
    const cls = `wc-${it.tone}${li.classList.contains("wc-kept") ? " wc-kept" : ""}`;
    if (li.className !== cls) li.className = cls;
    if (li.dataset.html !== it.html) {
      // Keep the focus on a button that is redrawn with the same action.
      const focusedAct = li.contains(document.activeElement) ? [...document.activeElement.attributes].find((a) => a.name.startsWith("data-"))?.name : null;
      li.innerHTML = it.html;
      li.dataset.html = it.html;
      if (focusedAct) li.querySelector(`[${focusedAct}]`)?.focus({ preventScroll: true });
    }
    const want = prev ? prev.nextElementSibling : host.firstElementChild;
    if (want !== li) host.insertBefore(li, want);
    prev = li;
  }
  for (const li of have.values()) li.remove();
}
