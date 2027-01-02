import translationsData from './translations.json';

export type SupportedLocale = 'es' | 'en';

export interface TranslationPatternRule {
  readonly es: string;
  readonly en: string;
}

export interface TranslationsCatalogJson {
  readonly meta: {
    readonly gameTitle: string;
    readonly version: string;
    readonly defaultLocale: SupportedLocale;
    readonly supportedLocales: readonly SupportedLocale[];
  };
  readonly keys: Record<string, { readonly es: string; readonly en: string }>;
  readonly phrases: Record<string, string>;
  readonly patterns: readonly TranslationPatternRule[];
}

export type LocaleChangeListener = (locale: SupportedLocale) => void;

const LOCALE_STORAGE_KEY = 'litd_locale_v1';

/**
 * Mirrors CrispTextPipeline's gothic symbol sanitizer so both raw and sanitized
 * 2D Phaser strings hit the exact JSON dictionary seamlessly.
 */
function sanitizeForLookup(input: string): string {
  return input
    .replace(/📍|🌅|🌸|🌳/g, '❖')
    .replace(/🐈‍⬛/g, '✦')
    .replace(/🪞|🌿|🗡|🔔|⚔|🏹|🌑|🔥|🥈|⚡|🦁|💀/g, '▸')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export class I18nService {
  private static instance: I18nService | null = null;

  private readonly catalog: TranslationsCatalogJson = translationsData as unknown as TranslationsCatalogJson;
  private currentLocale: SupportedLocale = 'es';
  private readonly listeners: Set<LocaleChangeListener> = new Set();

  private readonly esToEnExact: Map<string, string> = new Map();
  private readonly enToEsExact: Map<string, string> = new Map();
  private readonly compiledEsPatterns: Array<{ regex: RegExp; enTemplate: string }> = [];
  private readonly enMemo: Map<string, string> = new Map();
  private static readonly MEMO_LIMIT = 6000;
  private static readonly PREFIX_ICON_REGEX = /^((?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?|[🎯▸❖✦•])+)\s+(.*)$/su;
  private static readonly HAS_WORDS_REGEX = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/;

  private constructor() {
    this.buildLookupTables();
    this.currentLocale = this.detectInitialLocale();
  }

  public static getInstance(): I18nService {
    if (!I18nService.instance) {
      I18nService.instance = new I18nService();
    }
    return I18nService.instance;
  }

  public getCatalog(): TranslationsCatalogJson {
    return this.catalog;
  }

  public getLocale(): SupportedLocale {
    return this.currentLocale;
  }

  public isEnglish(): boolean {
    return this.currentLocale === 'en';
  }

  public setLocale(locale: SupportedLocale): SupportedLocale {
    const normalized: SupportedLocale = locale === 'en' ? 'en' : 'es';
    const changed = normalized !== this.currentLocale;
    this.currentLocale = normalized;

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
      }
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = normalized;
      }
    } catch {
      // Ignore private browsing / headless storage restrictions
    }

    if (changed) {
      this.enMemo.clear();
      this.listeners.forEach(cb => {
        try {
          cb(normalized);
        } catch {
          // Safeguard listener isolation
        }
      });
    }
    return this.currentLocale;
  }

  public toggleLocale(): SupportedLocale {
    return this.setLocale(this.currentLocale === 'es' ? 'en' : 'es');
  }

  public onLocaleChange(listener: LocaleChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Resolves a structured JSON key (`ui.title.header`, `html.instructions_bar`, etc.)
   * with optional `{param}` interpolation.
   */
  public t(key: string, params?: Record<string, string | number>): string {
    const entry = this.catalog.keys[key];
    if (!entry) {
      return this.tr(key);
    }
    let out = entry[this.currentLocale] ?? entry.es ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        out = out.split(`{${k}}`).join(String(v));
      }
    }
    return out;
  }

  /**
   * Translates any canonical Spanish UI/dialogue/HUD string into the active locale
   * (or restores Spanish when `currentLocale === 'es'`), preserving surrounding whitespace
   * and prefix symbols (`🎯 `, `▸ `, `❖ `, `«...»`).
   */
  public tr(input: string): string {
    if (!input || typeof input !== 'string') return input;

    const leadingMatch = input.match(/^\s*/);
    const trailingMatch = input.match(/\s*$/);
    const leading = leadingMatch ? leadingMatch[0] : '';
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const trimmed = input.trim();
    if (!trimmed) return input;

    if (this.currentLocale === 'es') {
      const restored = this.enToEsExact.get(trimmed);
      return restored ? `${leading}${restored}${trailing}` : input;
    }

    // Fast path: purely numeric / symbolic HUD strings (HP 85/100, 🧭 12m, 45%) never need translation
    if (!I18nService.HAS_WORDS_REGEX.test(trimmed)) {
      return input;
    }

    const memoHit = this.enMemo.get(trimmed);
    if (memoHit !== undefined) {
      return memoHit === trimmed ? input : `${leading}${memoHit}${trailing}`;
    }

    const translated = this.translateFullEsToEn(trimmed);
    if (this.enMemo.size > I18nService.MEMO_LIMIT) {
      this.enMemo.clear();
    }
    this.enMemo.set(trimmed, translated);
    return translated === trimmed ? input : `${leading}${translated}${trailing}`;
  }

  private translateFullEsToEn(trimmed: string): string {
    // 1. Direct exact phrase lookup (O(1))
    const direct = this.esToEnExact.get(trimmed);
    if (direct) return direct;

    // 2. Guillemet-wrapped quote lookup (`«...»`)
    if (trimmed.startsWith('«') && trimmed.endsWith('»')) {
      const inner = trimmed.slice(1, -1);
      const innerDirect = this.esToEnExact.get(inner);
      if (innerDirect) return `“${innerDirect}”`;
    }

    // 3. Prefix-icon tolerant lookup (e.g. `🎯 ...`, `▸ ...`, `❖ ...`, `✦ ...`)
    const prefixMatch = trimmed.match(I18nService.PREFIX_ICON_REGEX);
    if (prefixMatch) {
      const icon = prefixMatch[1];
      const rest = prefixMatch[2];
      const translatedRest = this.translateCoreEsToEn(rest);
      if (translatedRest !== rest) return `${icon} ${translatedRest}`;
    }

    // 4. Regex pattern rules + segment-wise fallback
    return this.translateCoreEsToEn(trimmed);
  }

  /** Translates composite HUD labels segment-by-segment (`Espada Corta · [T] Lanzar`, `A | B`). */
  private translateSegments(core: string): string {
    for (const separator of [' · ', ' | ', ' — ']) {
      if (!core.includes(separator)) continue;
      const parts = core.split(separator);
      let changed = false;
      const mapped = parts.map(part => {
        const trimmedPart = part.trim();
        if (!trimmedPart) return part;
        const exactPart = this.esToEnExact.get(trimmedPart);
        if (exactPart) {
          changed = true;
          return part.replace(trimmedPart, exactPart);
        }
        const prefixPart = trimmedPart.match(I18nService.PREFIX_ICON_REGEX);
        if (prefixPart) {
          const inner = this.esToEnExact.get(prefixPart[2]);
          if (inner) {
            changed = true;
            return part.replace(trimmedPart, `${prefixPart[1]} ${inner}`);
          }
        }
        return part;
      });
      if (changed) return mapped.join(separator);
    }
    return core;
  }

  private translateCoreEsToEn(core: string): string {
    const exact = this.esToEnExact.get(core);
    if (exact) return exact;

    for (const rule of this.compiledEsPatterns) {
      if (rule.regex.test(core)) {
        return core.replace(rule.regex, (_match, ...groups) => {
          let result = rule.enTemplate;
          for (let i = 0; i < groups.length - 2; i++) {
            const captured = groups[i] ?? '';
            const translatedCapture = this.esToEnExact.get(String(captured)) ?? String(captured);
            result = result.split(`$${i + 1}`).join(translatedCapture);
          }
          return result;
        });
      }
    }
    return this.translateSegments(core);
  }

  private buildLookupTables(): void {
    const registerPair = (es: string, en: string) => {
      const esTrim = es.trim();
      const enTrim = en.trim();
      if (!esTrim || !enTrim) return;
      this.esToEnExact.set(esTrim, enTrim);
      if (!this.enToEsExact.has(enTrim)) {
        this.enToEsExact.set(enTrim, esTrim);
      }

      const esSan = sanitizeForLookup(esTrim);
      const enSan = sanitizeForLookup(enTrim);
      if (esSan && enSan && !this.esToEnExact.has(esSan)) {
        this.esToEnExact.set(esSan, enSan);
      }
      if (esSan && enSan && !this.enToEsExact.has(enSan)) {
        this.enToEsExact.set(enSan, esSan);
      }

      const esUpper = esTrim.toUpperCase();
      const enUpper = enTrim.toUpperCase();
      if (esUpper !== esTrim && !this.esToEnExact.has(esUpper)) {
        this.esToEnExact.set(esUpper, enUpper);
      }
      if (enUpper !== enTrim && !this.enToEsExact.has(enUpper)) {
        this.enToEsExact.set(enUpper, esUpper);
      }
    };

    for (const pair of Object.values(this.catalog.keys)) {
      registerPair(pair.es, pair.en);
    }
    for (const [es, en] of Object.entries(this.catalog.phrases)) {
      registerPair(es, en);
    }
    for (const rule of this.catalog.patterns) {
      try {
        this.compiledEsPatterns.push({
          regex: new RegExp(rule.es),
          enTemplate: rule.en
        });
      } catch {
        // Ignore malformed pattern
      }
    }
  }

  private detectInitialLocale(): SupportedLocale {
    try {
      if (typeof window !== 'undefined' && window.location) {
        const params = new URLSearchParams(window.location.search);
        const queryLang = params.get('lang')?.toLowerCase();
        if (queryLang === 'en' || queryLang === 'es') {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(LOCALE_STORAGE_KEY, queryLang);
          }
          return queryLang;
        }
      }
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
        if (saved === 'en' || saved === 'es') {
          return saved;
        }
      }
    } catch {
      // Fallback to default
    }
    return this.catalog.meta.defaultLocale || 'es';
  }
}

export const i18n = I18nService.getInstance();

export function t(key: string, params?: Record<string, string | number>): string {
  return i18n.t(key, params);
}

export function tr(text: string): string {
  return i18n.tr(text);
}
