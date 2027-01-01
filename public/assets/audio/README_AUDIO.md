# Banda Sonora Original — The Light in the Darkness

Esta carpeta contiene las pistas de audio reales (`.mp3` / `.ogg`) usadas por el motor de **Audio Híbrido** (`src/infrastructure/audio/WebAudioSoundAdapter.ts`).

## Pistas integradas actualmente
- `epic_walk_on_the_albion.mp3` — **«Epic Walk on the Albion»** (Composición original de Kevin · 48 kHz, 1:45).
  - Asignada actualmente a: Pantalla de Título, Prólogo, Acto I (Oakhaven), Acto III (El Gran Puente de Piedra), Epílogo y Créditos Finales (2D y 3D).

## Cómo añadir nuevas composiciones
1. Guarda el nuevo archivo `.mp3` u `.ogg` en esta carpeta (`public/assets/audio/`).
2. Registra su entrada en `src/domain/audio/RealMusicCatalog.ts` y asígnala al `SoundscapeTrackId` que prefieras:
   - `bgm_oakhaven_dawn` — Título / Oakhaven Alba
   - `bgm_oakhaven_night` — Acto I Oakhaven Noche / Prólogo
   - `bgm_crypts_san_jude` — Criptas de San Judas
   - `bgm_black_willow` — Bosque del Sauce Negro
   - `bgm_belltower_crucible` — Acto II Campanario y Crisol
   - `bgm_great_stone_bridge` — Acto III Gran Puente de Piedra
   - `bgm_londinium_city` — Acto IV Londinium
   - `bgm_cathedral_abyss` — Acto V Catedral Invertida
   - `bgm_boss_inquisition` — Jefes Actos I–III (Morwenna, Crisol, Vane)
   - `bgm_boss_final_eclipse` — Jefes Finales Actos IV–V (Malphas, Astaroth)
   - `bgm_first_dawn_epilogue` — Epílogo y Créditos Finales

Cualquier pista no asignada sigue usando automáticamente el sintetizador gótico procedural como respaldo.
