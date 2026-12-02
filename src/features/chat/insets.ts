/**
 * The conversation header and composer float over the messages. These refs
 * publish their heights to the parent so the list can pad itself to match.
 */
const track = (property: '--top-inset' | '--bottom-inset') => (node: HTMLElement | null) => {
  const frame = node?.parentElement;
  if (!node || !frame) return;
  const apply = () => frame.style.setProperty(property, `${node.offsetHeight}px`);
  apply();
  const observer = new ResizeObserver(apply);
  observer.observe(node);
  return () => observer.disconnect();
};

export const topInset = track('--top-inset');
export const bottomInset = track('--bottom-inset');
