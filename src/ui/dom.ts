type Child = Node | string | null | false;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<HTMLElementTagNameMap[K]>;

/**
 * Maakt een HTML-element. Tekst wordt altijd als gewone tekst geplaatst, dus een
 * naam van een andere speler kan nooit HTML worden.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props<K> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.filter((child): child is Node | string => child !== null && child !== false));
  return element;
}

/** Past tekst alleen aan als die echt anders is. */
export function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
