const sections = [
  ".d2-section-heading", ".d2-collections", ".d2-filters", ".d2-results",
  ".product-card", ".catalog-message", ".d2-pagination",
  ".d2-story-copy > *", ".d2-story-image", ".d2-faq > div:first-child", ".faq-item",
  ".product-thumbnails", ".product-detail-copy > *:not(.product-accordions)", ".product-accordion",
  ".d2-bag-list li", ".d2-bag-total", ".checkout-form-section", ".checkout-payment-section",
  ".order-summary", ".account-details > div", ".account-order-entry", ".account-auth-form > *",
  ".track-form", ".tracking-stage", ".tracked-order-items", ".tracked-order-total",
  ".d2-footer-inner > div", ".d2-footer-base",
].join(", ");

export function observeScrollMotion() {
  if (!window.IntersectionObserver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        target.dataset.reveal = "pending";
        continue;
      }
      // Leave already visible server-rendered content in place during hydration.
      if (target.dataset.reveal === "pending") target.dataset.reveal = "entered";
      observer.unobserve(target);
    }
  });

  const watch = (node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches(sections)) observer.observe(node);
    node.querySelectorAll(sections).forEach((item) => observer.observe(item));
  };

  const root = document.getElementById("root");
  watch(root);
  // Product lists, account pages and checkout can mount after the first render.
  const updates = new MutationObserver((changes) => {
    for (const change of changes) change.addedNodes.forEach(watch);
  });
  updates.observe(root, { childList: true, subtree: true });
  return () => {
    updates.disconnect();
    observer.disconnect();
  };
}
