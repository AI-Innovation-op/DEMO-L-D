# Ficha de Composición Musical — Los 3 Temas Restantes de la BSO

Tu composición original **«Epic Walk on the Albion»** (`public/assets/audio/epic_walk_on_the_albion.mp3`) ya viste de gala la portada, el alba y la noche de Oakhaven, el Gran Puente de Piedra, el Epílogo del Primer Amanecer y los Créditos Finales.

Mientras compones el resto de tu banda sonora, el motor híbrido (`WebAudioSoundAdapter`) cubre automáticamente las demás zonas con síntesis gótica procedural sin errores ni silencios. Cuando tengas listas tus nuevas piezas, **con solo 3 pistas adicionales cubrirás el 100% del juego**:

---

## 1. `gothic_mystery_crypts.mp3` — *Misterio Gótico, Criptas y Campanario*

* **Dónde sonará:**
  * `bgm_crypts_san_jude` (Criptas subterráneas de San Jude)
  * `bgm_black_willow` (Bosque del Sauce Negro)
  * `bgm_belltower_crucible` (Acto II: El Campanario y la Fundición del Crisol)
* **Carácter y emoción:** Tensión contenida, humedad de piedra antigua, clandestinidad, ecos de campanas lejanas y raíces susurrantes.
* **Referencias musicales / Tonalidad sugerida:**
  * **Tonalidad:** *Re menor armónico* o *Mi frigio* (complementa muy bien el carácter épico de *Epic Walk on the Albion*).
  * **Tempo recomendado:** `76 – 88 BPM` (compás `3/4` o `6/8` hipnótico, o `4/4` pausado).
  * **Instrumentación ideal:** Arpegios de cuerda pulsada / arpa celta oscura o clavecín suave, violonchelo grave sostenido, órgano de cámara tenue y percusión metálica espaciada (yunque o campana grave con mucha reverberación).
* **Duración recomendada para buen bucle:** `90 a 135 segundos`, dejando que el último compás vuelva al acorde base sin corte brusco (`fadeInSec: 1.0`, `fadeOutSec: 0.65`).

---

## 2. `boss_inquisition.mp3` — *Furia del Cáliz Solar (Jefes de la Inquisición)*

* **Dónde sonará:**
  * `bgm_boss_inquisition` (Duelos contra **Madre Morwenna**, **Inquisidor de Hierro**, **Guardián del Crisol** y **Capitán Áureo Vane**).
* **Carácter y emoción:** Dogma implacable, fuego inquisitorial, acero contra escudo, urgencia marcial.
* **Referencias musicales / Tonalidad sugerida:**
  * **Tonalidad:** *La menor* o *Do menor* con quintas marcadas y cromatismos tensos.
  * **Tempo recomendado:** `128 – 142 BPM` (`4/4` enérgico o `7/8` agresivo).
  * **Instrumentación ideal:** Timbales de guerra, ostinato rápido de violines/violas (*staccato*), metales graves (trombones/trompas), órgano de catedral furioso y coro litúrgico oscuro.
* **Duración recomendada para buen bucle:** `85 a 120 segundos` con arranque directo en los primeros `2 segundos` para que el inicio del combate impacte al instante (`fadeInSec: 0.35`, `fadeOutSec: 0.5`).

---

## 3. `boss_final_eclipse.mp3` — *El Sol del Abismo (Londinium, Catedral Invertida y Juicio Final)*

* **Dónde sonará:**
  * `bgm_boss_final_eclipse` (Combates finales de 2 fases contra **Rex Malphas / Alaric** en el Acto IV y **Astaroth, Padre de las Cenizas** en el Acto V).
  * *(Opcional)* Si compones una introducción o versión instrumental solemne (`cathedral_abyss.mp3`), también puedes asignarla a `bgm_londinium_city` y `bgm_cathedral_abyss`.
* **Carácter y emoción:** Tragedia paterna (Alaric y las nueve brujas), grandeza cósmica, sacrificio del León de las Brasas (Shalem) y lucha por el primer amanecer de Albion.
* **Referencias musicales / Tonalidad sugerida:**
  * **Tonalidad:** *Re menor* con modulaciones luminosas breves a *Fa mayor / Re mayor* (guiño melódico a *Epic Walk on the Albion* para cerrar el círculo narrativo).
  * **Tempo recomendado:** `136 – 152 BPM` (épico orquestal).
  * **Instrumentación ideal:** Órgano monumental + coro mixto dramático + cuerdas épicas + percusión profunda; incluir en el puente un motivo melódico de **«Epic Walk on the Albion»** hará que el clímax del Capítulo XX sea inolvidable.
* **Duración recomendada para buen bucle:** `110 a 160 segundos`.

---

## ⚙️ Formato de Exportación y Conexión en 1 Minuto

1. Exporta cada pista en **MP3 (`48000 Hz` o `44100 Hz`, `128–192 kbps`, sin carátula incrustada pesada)** y colócala en:
   * `public/assets/audio/gothic_mystery_crypts.mp3`
   * `public/assets/audio/boss_inquisition.mp3`
   * `public/assets/audio/boss_final_eclipse.mp3`

2. Abre [src/domain/audio/RealMusicCatalog.ts](file:///d:/Edged/src/domain/audio/RealMusicCatalog.ts) y añade las constantes junto a `EPIC_WALK_ON_THE_ALBION`:

```ts
export const GOTHIC_MYSTERY_CRYPTS: RealMusicTrackSpec = {
  id: 'gothic_mystery_crypts',
  title: 'Shadows Under San Jude', // Pon aquí el título oficial de tu tema
  composer: 'Kevin',
  url: '/assets/audio/gothic_mystery_crypts.mp3',
  baseGain: 0.74,
  loop: true,
  fadeInSec: 1.0,
  fadeOutSec: 0.65,
  ambientUnderlayScale: 0.32
};

export const BOSS_INQUISITION: RealMusicTrackSpec = {
  id: 'boss_inquisition',
  title: 'Wrath of the Solar Chalice', // Pon aquí el título oficial de tu tema
  composer: 'Kevin',
  url: '/assets/audio/boss_inquisition.mp3',
  baseGain: 0.84,
  loop: true,
  fadeInSec: 0.35,
  fadeOutSec: 0.5,
  ambientUnderlayScale: 0.15
};

export const BOSS_FINAL_ECLIPSE: RealMusicTrackSpec = {
  id: 'boss_final_eclipse',
  title: 'Sun of the Abyss', // Pon aquí el título oficial de tu tema
  composer: 'Kevin',
  url: '/assets/audio/boss_final_eclipse.mp3',
  baseGain: 0.86,
  loop: true,
  fadeInSec: 0.4,
  fadeOutSec: 0.6,
  ambientUnderlayScale: 0.15
};
```

3. Y conéctalas en `REAL_MUSIC_TRACK_ASSIGNMENTS` dentro del mismo archivo:

```ts
export const REAL_MUSIC_TRACK_ASSIGNMENTS: Partial<Record<SoundscapeTrackId, RealMusicTrackSpec>> = {
  bgm_oakhaven_dawn: EPIC_WALK_ON_THE_ALBION,
  bgm_oakhaven_night: EPIC_WALK_ON_THE_ALBION,
  bgm_great_stone_bridge: EPIC_WALK_ON_THE_ALBION,
  bgm_first_dawn_epilogue: EPIC_WALK_ON_THE_ALBION,

  bgm_crypts_san_jude: GOTHIC_MYSTERY_CRYPTS,
  bgm_black_willow: GOTHIC_MYSTERY_CRYPTS,
  bgm_belltower_crucible: GOTHIC_MYSTERY_CRYPTS,
  bgm_boss_inquisition: BOSS_INQUISITION,
  bgm_boss_final_eclipse: BOSS_FINAL_ECLIPSE
};
```

> [!TIP]
> **Importante:** Conecta cada entrada en `REAL_MUSIC_TRACK_ASSIGNMENTS` únicamente cuando su archivo `.mp3` ya esté copiado dentro de `public/assets/audio/`, así nunca habrá peticiones HTTP 404 en el navegador.
