import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { i18n } from '../../src/domain/i18n/I18nService';
import { ProphecyRepository } from '../../src/domain/mission/Mission';
import { CrossModeSaveBridge } from '../../src/domain/save/CrossModeSaveBridge';
import { sanitizeGothicText } from '../../src/presentation/ui/CrispTextPipeline';

const ROOT = path.resolve(__dirname, '../..');

describe('Sistema de Internacionalización JSON (ES ↔ EN) en 2D y 3D', () => {
  beforeEach(() => {
    i18n.setLocale('es');
  });

  afterEach(() => {
    i18n.setLocale('es');
  });

  it('ships valid, duplicate-free JSON translation catalog mirrored in src/domain/i18n and public/assets/i18n', () => {
    const srcJsonPath = path.join(ROOT, 'src/domain/i18n/translations.json');
    const pubJsonPath = path.join(ROOT, 'public/assets/i18n/translations.json');

    expect(fs.existsSync(srcJsonPath)).toBe(true);
    expect(fs.existsSync(pubJsonPath)).toBe(true);

    const srcRaw = fs.readFileSync(srcJsonPath, 'utf8');
    const pubRaw = fs.readFileSync(pubJsonPath, 'utf8');
    expect(pubRaw).toBe(srcRaw);

    const parsed = JSON.parse(srcRaw);
    expect(parsed.meta.supportedLocales).toEqual(['es', 'en']);
    expect(Object.keys(parsed.keys).length).toBeGreaterThanOrEqual(15);
    expect(Object.keys(parsed.phrases).length).toBeGreaterThanOrEqual(500);
    expect(parsed.patterns.length).toBeGreaterThanOrEqual(35);
  });

  it('translates structured keys, exact UI/dialogue phrases, sanitized 2D strings, and dynamic regex patterns cleanly', () => {
    expect(i18n.getLocale()).toBe('es');
    expect(i18n.t('ui.title.header')).toBe('ALBION TE ESPERA');

    const events: string[] = [];
    const unsubscribe = i18n.onLocaleChange(loc => events.push(loc));

    i18n.setLocale('en');
    expect(events).toEqual(['en']);
    expect(i18n.t('ui.title.header')).toBe('ALBION AWAITS');
    expect(i18n.t('html.instructions_bar')).toContain('Move');
    expect(i18n.t('html.instructions_bar')).toContain('USB Gamepad');

    // Exact phrase & sanitized gothic text lookup
    expect(i18n.tr('⚔ Nueva partida (Modo 2D)')).toBe('⚔ New Game (2D Mode)');
    const sanitizedEs = sanitizeGothicText('⚔ Nueva partida (Modo 2D)');
    expect(i18n.tr(sanitizedEs)).toBe(sanitizeGothicText('⚔ New Game (2D Mode)'));

    // Prefix icon + objective lookup
    expect(
      i18n.tr('🎯 Auxilia a Gedeón o Marta [E] junto al atrio de San Jude o conversa con Padre Cedric [E]')
    ).toBe("🎯 Aid Gideon or Martha [E] by Saint Jude's atrium or speak with Father Cedric [E]");

    // Dynamic regex pattern rules (3D braziers, chapter headers, save badges)
    expect(
      i18n.tr('Destruye los Braseros Narcóticos [J]/[K] (2/3) para despertar ciudadanos y debilitar a Malphas')
    ).toBe('Destroy the Narcotic Braziers [J]/[K] (2/3) to awaken citizens and weaken Malphas');
    expect(i18n.tr('📜 CAPÍTULO IV · LA BOTICA DE LAS CENIZAS')).toBe('📜 CHAPTER IV · THE APOTHECARY OF ASHES');
    expect(i18n.tr('Bálsamo de la Doncella (x3)')).toBe("Maiden's Balm (x3)");
    expect(i18n.tr('🕯️ [E] AUXILIAR A MARTA DEL VALLE (CAP. I)')).toBe('🕯️ [E] AID MARTHA OF THE VALE (CH. I)');
    expect(i18n.tr('✦ Ranuras de Reliquia: 1/2 | Bono de Parry: +70ms | Reducción de Fatiga: 0%')).toBe(
      '✦ Relic Slots: 1/2 | Parry Bonus: +70ms | Fatigue Reduction: 0%'
    );
    expect(i18n.tr('Continuar · V · Catedral Invertida')).toBe('Continue · V · Inverted Cathedral');

    // Prophecy multi-line translation
    const prophecy = new ProphecyRepository();
    expect(prophecy.getFullOriginalText()).toContain(
      'only the Darkness that chooses to love shall be the sole Light in the Darkness'
    );

    // Lossless round-trip restoration back to Spanish
    i18n.toggleLocale();
    expect(i18n.getLocale()).toBe('es');
    expect(i18n.tr('ALBION AWAITS')).toBe('ALBION TE ESPERA');
    expect(prophecy.getFullOriginalText()).toContain(
      'solo la Oscuridad que elija amar será la única Luz en las Tinieblas'
    );

    unsubscribe();
  });

  it('preserves active locale inside CrossModeSaveBridge unified JSON backups', () => {
    i18n.setLocale('en');
    const json = CrossModeSaveBridge.exportUnifiedBackupJson();
    expect(json).toContain('"locale": "en"');

    i18n.setLocale('es');
    expect(i18n.getLocale()).toBe('es');

    expect(CrossModeSaveBridge.importUnifiedBackupJson(json)).toBe(true);
    expect(i18n.getLocale()).toBe('en');
  });
});
