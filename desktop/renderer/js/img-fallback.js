/* Pictures that should simply disappear when their file is missing (unit covers, for example).
 * The app's Content-Security-Policy blocks inline handlers such as onerror="this.hidden=true", so markup marks
 * such an <img> with data-hide-on-error and this one document listener hides it instead.
 * (Image "error" events don't bubble, hence the capture phase.) */
export function wireImageFallback(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || wireImageFallback.wired) return;
  wireImageFallback.wired = true;
  doc.addEventListener("error", (e) => {
    const img = e.target;
    if (img?.tagName === "IMG" && img.hasAttribute("data-hide-on-error")) img.hidden = true;
  }, true);
}
