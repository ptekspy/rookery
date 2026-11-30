type Child = Node | string | null | undefined | false;

export interface ElementProps {
  class?: string;
  text?: string;
  title?: string;
  type?: string;
  attrs?: Readonly<Record<string, string>>;
  data?: Readonly<Record<string, string>>;
  on?: { readonly [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void };
}

/** Create an element with classes, attributes, listeners and children in one expression. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  children: readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  if (props.text !== undefined) element.textContent = props.text;
  if (props.title) element.title = props.title;
  if (props.type) element.setAttribute('type', props.type);
  for (const [name, value] of Object.entries(props.attrs ?? {})) element.setAttribute(name, value);
  for (const [name, value] of Object.entries(props.data ?? {})) element.dataset[name] = value;
  for (const [name, listener] of Object.entries(props.on ?? {})) {
    element.addEventListener(name, listener as EventListener);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child);
  }
  return element;
}

export function clear(element: Element): void {
  element.replaceChildren();
}

/** Toggle several classes from a name -> condition map. */
export function setClasses(element: Element, classes: Readonly<Record<string, boolean>>): void {
  for (const [name, enabled] of Object.entries(classes)) element.classList.toggle(name, enabled);
}

/** A labelled button; `label` is also the accessible name when `text` is a symbol. */
export function button(text: string, label: string, onClick: () => void, className = 'btn'): HTMLButtonElement {
  return h('button', {
    class: className,
    text,
    type: 'button',
    title: label,
    attrs: { 'aria-label': label },
    on: { click: onClick },
  });
}

/**
 * A view is a function that brings its DOM up to date with a state. Views
 * are given the previous state too so they can skip work when the slice they
 * depend on has not changed.
 */
export interface View<T> {
  readonly element: HTMLElement;
  update(state: T, previous: T | null): void;
}
