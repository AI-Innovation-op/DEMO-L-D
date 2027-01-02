import { i18n } from '../../domain/i18n/I18nService';

/**
 * Live DOM translator for the HTML overlays of the 3D HD-2D mode.
 *
 * Walks every text node + `title`/`placeholder`/`alt` attribute inside a root element,
 * remembers the canonical Spanish source, renders the active locale from
 * `translations.json`, and keeps translating dynamic HUD/dialogue/objective updates
 * through a MutationObserver. Switching locale re-renders everything instantly.
 */

const TRANSLATABLE_ATTRS = ['title', 'placeholder', 'alt'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CANVAS', 'TEXTAREA', 'SELECT', 'OPTION']);

export class I18nDomTranslator {
  private readonly sourceText = new WeakMap<Text, string>();
  private readonly appliedText = new WeakMap<Text, string>();
  private readonly attrState = new WeakMap<Element, Map<string, { source: string; applied: string }>>();
  private observer: MutationObserver | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly root: HTMLElement) {}

  public start(): void {
    if (this.observer || typeof MutationObserver === 'undefined') return;

    this.translateTree(this.root, false);

    this.observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        if (m.type === 'characterData') {
          if (m.target.nodeType === Node.TEXT_NODE) {
            this.translateTextNode(m.target as Text, false);
          }
        } else if (m.type === 'childList') {
          m.addedNodes.forEach(node => this.translateTree(node, false));
        } else if (m.type === 'attributes' && m.target instanceof Element && m.attributeName) {
          this.translateAttribute(m.target, m.attributeName, false);
        }
      }
    });

    this.observer.observe(this.root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS]
    });

    this.unsubscribe = i18n.onLocaleChange(() => this.refresh());
  }

  public refresh(): void {
    this.translateTree(this.root, true);
  }

  public dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private translateTree(node: Node, force: boolean): void {
    if (node.nodeType === Node.TEXT_NODE) {
      this.translateTextNode(node as Text, force);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (SKIP_TAGS.has(el.tagName)) return;

    TRANSLATABLE_ATTRS.forEach(attr => {
      if (el.hasAttribute(attr)) this.translateAttribute(el, attr, force);
    });

    el.childNodes.forEach(child => this.translateTree(child, force));
  }

  private translateTextNode(node: Text, force: boolean): void {
    const parentTag = node.parentElement?.tagName;
    if (parentTag && SKIP_TAGS.has(parentTag)) return;

    const current = node.data;
    const applied = this.appliedText.get(node);

    if (applied === undefined || current !== applied) {
      // The app wrote new content: treat it as the new canonical source string
      this.sourceText.set(node, current);
    } else if (!force) {
      return;
    }

    const source = this.sourceText.get(node) ?? current;
    const out = i18n.tr(source);
    this.appliedText.set(node, out);
    if (out !== current) {
      node.data = out;
    }
  }

  private translateAttribute(el: Element, attr: string, force: boolean): void {
    const current = el.getAttribute(attr);
    if (current === null) return;

    let states = this.attrState.get(el);
    if (!states) {
      states = new Map();
      this.attrState.set(el, states);
    }
    const state = states.get(attr);

    let source = current;
    if (state && current === state.applied) {
      if (!force) return;
      source = state.source;
    }

    const out = i18n.tr(source);
    states.set(attr, { source, applied: out });
    if (out !== current) {
      el.setAttribute(attr, out);
    }
  }
}
