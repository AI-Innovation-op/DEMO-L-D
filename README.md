# The Light in the Darkness (v1.0.0) — Double Blood

> **Edición Completa Dual HD-2D & 3D Action-Adventure** ambientada en un medievo anglosajón teocentrista oscuro.
> Desarrollado con **Phaser 3 (2.5D Crisp HD) + Three.js (3D HD-2D Gótico) + Web Audio API Híbrida + TypeScript + Vite** bajo principios rigurosos de **Domain-Driven Design (DDD)**.

🌐 **Jugar Ahora en el Navegador (GitHub Pages):**
* ⚔️ **[Edición 2.5D Pixel-Art + Selector Dual](https://ai-innovation-op.github.io/DEMO-L-D/)**
* 🏰 **[Entrada Directa Modo 3D HD-2D](https://ai-innovation-op.github.io/DEMO-L-D/#3d)**

---

> [!IMPORTANT]
> ### 🛡️ PROPIEDAD INTELECTUAL, UNIVERSO NARRATIVO Y DERECHOS DE AUTOR
> **Toda la obra literaria original, universo narrativo, personajes, mitología, facciones, manuscritos y lore de este proyecto fueron creados y son propiedad exclusiva de KEVIN.**
> 
> *Todos los derechos de autor reservados © Kevin — "The Light in the Darkness" / "Double Blood" (2026).*
> 
> *Queda terminantemente prohibida la copia, reproducción, distribución, adaptación, comercialización o apropiación no autorizada de esta narrativa, sus textos canónicos, sus personajes (Thomas, Khaterine, Elowen, Shalem, Padre Cedric, Madre Morwenna, Capitán Vane, Rex Malphas / Alaric, Astaroth) y su cosmología sin el consentimiento expreso y por escrito del autor.*

---

## ✨ Novedades de la Edición Completa `v1.0.0`

* **Doble Motor Jugable Integrado (2.5D Clásico + 3D HD-2D):**
  Alterna en cualquier momento desde la portada (o vía `#3d`) entre la campaña **2.5D en Phaser 3 (`1280×720` Crisp Pixel-Art)** y la experiencia **3D en Three.js** con arquitectura gótica texturizada en pixel-art HD-2D (`NearestFilter`), vitrales radiales, cámara inteligente anti-oclusión y dioramas animados en los 5 Actos + subzonas + Epílogo.
* **115 Activos Visuales Originales (*Visual Pack v2*):**
  Spritesheets de 8 fotogramas para héroes, aliados, esbirros y los 5 jefes mayores (con formas despertadas de fase 2 para Rex Malphas, Astaroth y **Shalem León de las Brasas**), 20 retratos expresivos, iconos HD de armas/reliquias, hitos animados de escenario y 8 ilustraciones panorámicas de carga y capítulos.
* **Campaña Completa de 20 Capítulos + Dilema Moral + Epílogo Jugable + Créditos Ilustrados:**
  Recorre los 5 Actos canónicos, las incursiones opcionales en las **Criptas de San Jude** y el **Bosque del Sauce Negro**, la decisión moral del **Capítulo XX** (*Sello de la Aurora Gris* vs *Trono de Ceniza*), el **Epílogo Jugable: El Primer Amanecer en Oakhaven** y la escena final de **Créditos Ilustrados (`FinalCreditsScene`)** con diorama viviente al amanecer.
* **Motor de Audio Híbrido de 4 Canales + BSO Original de Kevin:**
  Integra la composición musical original **«Epic Walk on the Albion»** (compuesta por **Kevin**, derechos reservados © Kevin) con bucle sin costuras (*gapless WebAudio*), crossfades dinámicos, paisaje sonoro gótico procedural para criptas/jefes y mezclador independiente de 4 canales (*Maestro, Música, Efectos SFX y Ambiente*).
* **Puente de Guardado Cruzado 2D ↔ 3D (`CrossModeSaveBridge`):**
  Sincroniza automáticamente actos desbloqueados, nivel, experiencia, armas, reliquias, fragmentos de profecía, epílogo completado y ajustes de audio entre los modos 2D y 3D, con exportación e importación de copias de seguridad en `.json`.
* **Soporte Completo de Teclado y Mando USB / Bluetooth (Gamepad API):**
  Compatible con mandos Xbox, PlayStation y USB estándar tanto en 2D como en 3D, con detección en caliente, vibración/haptics contextuales y HUD adaptativo.
* **Internacionalización Bilingüe Completa (`Español` / `English`) Basada en JSON:**
  Catálogo centralizado en [src/domain/i18n/translations.json](file:///d:/Edged/src/domain/i18n/translations.json) (espejado en [public/assets/i18n/translations.json](file:///d:/Edged/public/assets/i18n/translations.json)) con cambio de idioma en tiempo real (`🌐 ES | EN`) en portada, códice de pausa 2D, HUD 3D y menú de pausa 3D, además de parámetro directo `?lang=en` / `?lang=es`.

---

## 📚 Manuscritos Canónicos de la Novela (20 Capítulos en 5 Actos)

Los textos completos de la obra literaria de Kevin se encuentran archivados en el directorio [docs/novela/](file:///d:/Edged/docs/novela/):

* 📜 **[Compendio General e Índice de la Obra](file:///d:/Edged/docs/novela/INDICE_Y_COMPENDIO.md)**: Fichas de autor, mapa de personajes, facciones, cosmología y registro de derechos de autor.
* 🌒 **[Prólogo: La Noche de la Luna Roja](file:///d:/Edged/docs/novela/00_PROLOGO_Y_COSMOLOGIA.md)**: El sacrificio de las nueve brujas, el nacimiento marcado de Thomas, el rescate clandestino de Khaterine, la infancia vigilada de Elowen y el dogma del Cáliz Solar.
* ⚔️ **[Acto I: Cenizas en Oakhaven (Caps. I a VI)](file:///d:/Edged/docs/novela/ACTO_1_OAKHAVEN_CAPS_01_06.md)**: Thomas monaguillo, el pájaro de madera tallado, la invasión de Madre Morwenna, el sacrificio del Padre Cedric, las Criptas de San Jude, el Bosque del Sauce Negro y la captura de Elowen.
* 🔔 **[Acto II: El Campanario y Granero del Sur (Caps. VII a IX)](file:///d:/Edged/docs/novela/ACTO_2_CAMPANARIO_CAPS_07_09.md)**: El martirio de Elowen sobre sal gruesa, el mensaje en el pájaro de madera, el desentierro del *Colmillo del Sauce Negro* y la destrucción del crisol inquisitorial.
* 🌉 **[Acto III: El Gran Puente de Piedra — El Camino de los Herejes (Caps. X a XIII)](file:///d:/Edged/docs/novela/ACTO_3_GRAN_PUENTE_CAPS_10_13.md)**: La marcha en la niebla fluvial, la liberación del convoy de campesinos de Martín y Tobías, el duelo contra el escudo de torre del Capitán Áureo Vane y la toma del mandoble *Falso Veredicto*.
* 👑 **[Acto IV: Londinium — La Ciudadela Dorada (Caps. XIV a XVII)](file:///d:/Edged/docs/novela/ACTO_4_LONDINIUM_CAPS_14_17.md)**: La entrada por acueductos, el Salón de los Espejos, la revelación desgarradora de Rex Malphas como Alaric (padre de Thomas y traidor del aquelarre), el Decreto Real de la *Ley del Deseo* y el colapso del palacio.
* 🌌 **[Acto V: La Catedral Invertida — El Sol del Abismo (Caps. XVIII a XX)](file:///d:/Edged/docs/novela/ACTO_5_CATEDRAL_INVERTIDA_CAPS_18_20.md)**: El descenso a la arquitectura flotante sobre el vacío cósmico, la forja sagrada de *Alba Gris*, el sacrificio leonino de Shalem, el juicio final contra Astaroth y el primer amanecer sobre Albion.

---

## 👥 Personajes Principales

| Personaje | Rol Canónico | Estilo de Juego / Mecánica |
|---|---|---|
| **Thomas** | Protagonista híbrido, nacido del sacrificio de las 9 brujas. | Combo escalonado de 3 tajos cuerpo a cuerpo, fuego negro destructivo, parry perfecto y esquiva con cámara lenta. |
| **Khaterine** | Exiliada del Sauce Negro, protectora bajo hábito monacal. | Arquería y ráfagas arcanas violetas de largo alcance, alta resistencia espiritual y dagas rituales. |
| **Shalem** | Gran Marqués de las Brasas atrapado en un gato negro (y forma despertada de **León de las Brasas**). | Guía sarcástico en 2D/3D, tutor de combate, juez del minijuego de *Level Up* y aliado colosal en el Acto V. |
| **Elowen** | Hermana de destino de Thomas, símbolo de pureza y perdón. | Alquimista de Oakhaven (caldero curativo) y eje narrativo cuya *Gota de Luz Divina* permite forjar *Alba Gris*. |
| **Padre Cedric** | Sacerdote disidente de Oakhaven leal a la verdad. | Entrega el *Rosario de Madera*, el incensario litúrgico arrojadizo y la primera tablilla profética. |
| **Madre Morwenna** | Jefa del Acto I, inquisidora fanática del Cáliz Solar. | Ataques con incensario y báculo de fuego, invocación de Acechadores de Ceniza y embestidas piroclásticas. |
| **Guardián del Crisol** | Jefe del Acto II, verdugo de bronce del Campanario. | Martillazos sísmicos de fundición, salpicaduras de escoria y armadura pesada quebrantable con golpes cargados. |
| **Capitán Áureo Vane** | Jefe del Acto III, comandante de la guardia del Gran Puente. | Escudo de torre reflectante, cargas marciales y mandoble *Falso Veredicto*. |
| **Rex Malphas (Alaric)** | Jefe del Acto IV, monarca corrupto de Londinium y padre de Thomas. | Duelo en dos fases: esgrima real dorada y metamorfosis astral bajo la *Ley del Deseo*. |
| **Astaroth** | Jefe Final del Acto V, entidad primordial y Padre de las Cenizas. | Dos fases cósmicas: lluvias abisales, ondas gravitatorias del Sol Negro y dilema moral del Capítulo XX. |

---

## 🎮 Controles Unificados (Teclado & Mando USB / Bluetooth)

| Teclado | Mando (Xbox / PlayStation) | Acción | Descripción |
|---|---|---|---|
| `[W][A][S][D]` / Flechas | **Stick Izquierdo / Cruceta** | **Movimiento 2.5D / 3D** | Desplazamiento fluido con alineación al terreno y cámara dinámica. |
| `[J]` / Clic Izq. | **X / Cuadrado** | **Ataque Ligero / Arco** | Combo de 3 golpes con Thomas o disparo arcano triple con Khaterine. |
| `[K]` / Clic Der. | **Y / Triángulo** | **Ataque Pesado (×1.6)** | Tajo contundente que quiebra escudos y destruye la postura enemiga. |
| `[L]` | **LB / L1** | **Guardia / Parry Perfecto** | Bloqueo frontal; pulsado justo al impacto desvía, aturde y abre contraataque. |
| `[ESPACIO]` | **A / Cruz** o **RB / R1** | **Esquiva Perfecta** | Dash con *i-frames*, estela sombría y breve cámara lenta al esquivar al límite. |
| `[TAB]` | **Select / Back / Share** | **Cambio de Protagonista** | Alterna al instante entre Thomas y Khaterine conservando el compañero en escena. |
| `[T]` o `[Q]` | **RT / R2** | **Lanzar Arma / Habilidad** | Arroja el arma equipada para desarmar/aturdir a distancia o canaliza técnica especial. |
| `[E]` | **B / Círculo** (contextual) | **Interactuar / Recoger** | Habla con NPCs, ora en santuarios, usa el caldero de Elowen o ejecuta remates. |
| `[C]` | **L3** | **Charlar con Compañero** | Diálogos contextuales de historia con Khaterine, Thomas y Shalem según el acto. |
| `[I]` | **Cruceta Arriba** | **Arsenal & Reliquias** | Abre el inventario rápido de armas forjadas y tablillas de la Profecía Original. |
| `[M]` | **Cruceta Abajo** | **Juicio de Shalem** | Minijuego de bendiciones abismales y subida de atributos al llenar la barra de XP. |
| `[P]` o `[ESC]` | **Start / Options** | **Códice Gótico & Audio** | Pausa, mapa/crónica, mezclador de audio de 4 canales, backup JSON y selector 2D/3D. |

---

## 🏰 Escenarios, Subzonas y Epílogo

1. **Acto I: Oakhaven — Las Cenizas de la Inquisición** *(+ Criptas de San Jude y Bosque del Sauce Negro)*
   * Aldea Tudor al amanecer y bajo el asedio nocturno del Cáliz Solar, con incursiones jugables en las criptas subterráneas y el Sauce Negro ancestral antes de enfrentar a **Madre Morwenna**.
2. **Acto II: El Campanario y la Fundición del Crisol**
   * Torre de ladrillo y bronce con engranajes vivientes donde Elowen yace prisionera en la jaula de sal gruesa custodiada por el **Guardián del Crisol**.
3. **Acto III: El Gran Puente de Piedra — El Camino de los Herejes**
   * Viaducto monumental sobre la niebla del río Albion; rescata a los aldeanos enjaulados y quiebra la falange del **Capitán Áureo Vane**.
4. **Acto IV: Londinium — La Ciudadela de Mármol Dorado**
   * Columnatas imperiales, vapores narcóticos del Loto Negro y el Trono Astral donde aguarda la revelación paterna de **Rex Malphas (Alaric)**.
5. **Acto V: La Catedral Invertida — El Sol del Abismo**
   * Monolitos de obsidiana suspendidos en el vacío cósmico, forja de **Alba Gris**, despertar leonino de Shalem, combate final contra **Astaroth** y elección moral del Capítulo XX.
6. **Epílogo Jugable: Oakhaven — El Primer Amanecer**
   * Regreso pacífico a una Oakhaven bañada por la luz dorada del alba para conversar con los supervivientes, honrar a los caídos y cruzar hacia los **Créditos Ilustrados**.

---

## 🎵 Banda Sonora Original y Motor de Audio Híbrido

* **Tema Principal Incluido:** **«Epic Walk on the Albion»** — *Composición original de **Kevin*** (`public/assets/audio/epic_walk_on_the_albion.mp3`, `48 kHz`). Suena en la portada, el alba y vigilia de Oakhaven, el Gran Puente de Piedra, el Epílogo del Primer Amanecer y los Créditos Finales con continuidad sin cortes entre escenas.
* **Arquitectura Híbrida (`WebAudioSoundAdapter` + `RealMusicCatalog`):** Combina grabaciones reales en bucle exacto con paisajes ambientales procedurales (viento, fragua, criptas, coros abisales) y 30 efectos SFX sintetizados en tiempo real.
* ¿Quieres añadir nuevas composiciones tuyas para los jefes y criptas? Consulta [docs/FICHA_COMPOSICION_BSO_FALTANTE.md](file:///d:/Edged/docs/FICHA_COMPOSICION_BSO_FALTANTE.md) y [public/assets/audio/README_AUDIO.md](file:///d:/Edged/public/assets/audio/README_AUDIO.md).

---

## 🏛️ Arquitectura del Software (Domain-Driven Design - DDD)

```text
src/
├── domain/                      # Reglas puras del dominio (agnósticas del motor gráfico)
│   ├── audio/                   # ActSoundscapeCatalog (11 temas) y RealMusicCatalog
│   ├── boss/                    # Aggregate Root Boss (Morwenna, Crisol, Vane, Malphas, Astaroth)
│   ├── character/               # Character, Stats, LevelUpProgress, Dual-Switch
│   ├── combat/                  # DisarmManager, ComboSystem, Postura y Parry
│   ├── companion/               # ShalemCompanion (Guía, Sarcasmo, Minijuegos, Forma León)
│   ├── encounters/              # DungeonAreaManager y progresión espacial
│   ├── enemy/                   # Esbirros canónicos por acto y escalado táctico
│   ├── mission/                 # Misiones, rescates y Fragmentos de la Profecía
│   ├── save/                    # SessionStateStore + CrossModeSaveBridge (2D ↔ 3D + JSON)
│   ├── story/                   # Hitos narrativos de los 20 capítulos y dilema final
│   └── weapon/                  # Arsenal canónico (Espada Corta, Colmillo, Falso Veredicto, Alba Gris)
│
├── application/                 # Casos de uso y puertos desacoplados
│   ├── ports/                   # IAudioPort, IDialoguePort
│   └── usecases/                # CombatUseCases, ShalemUseCases
│
├── infrastructure/              # Adaptadores técnicos concretos
│   ├── assets/                  # AssetPathResolver (rutas portables web / itch.io / desktop)
│   ├── audio/                   # WebAudioSoundAdapter (Motor híbrido MP3 + síntesis 4 canales)
│   ├── dialogue/                # DialogueRepository (Diálogos canónicos de los 5 Actos + Epílogo)
│   ├── graphics/                # ProceduralAssetGenerator y validación de atlas
│   └── input/                   # GamepadInputAdapter (Mando USB / Bluetooth con haptics)
│
└── presentation/                # Motores visuales sincronizados (2D Phaser + 3D Three.js)
    ├── scenes/                  # Boot, Title, Loading, StoryIntro, GameScene (2.5D), HUD,
    │                            # MenuModal, CharacterDialogue, Inventory, ShalemMinigame,
    │                            # Cinematic y FinalCreditsScene
    ├── three/                   # Oakhaven3DExperience (Actos I–V + Epílogo 3D),
    │                            # GothicMaterialLibrary3D (15 texturas pixel-art HD-2D),
    │                            # GothicArchitectureBuilder3D y VisualPackV2Catalog
    ├── ui/                      # GothicUITheme y marcos ornamentales de alta nitidez
    └── main.ts                  # Arranque dual Phaser 3 / Three.js
```

---

## 🛠️ Instalación, Pruebas, Empaquetado Web (itch.io) y Escritorio (`.exe`)

```powershell
# 1. Instalar dependencias
npm install

# 2. Servidor de desarrollo local (http://localhost:3000 para 2D | http://localhost:3000/#3d para 3D)
npm run dev

# 3. Ejecutar la suite completa de tests automatizados (Vitest)
npm test

# 4. Compilar versión de producción portable en dist/
npm run build

# 5. Generar paquete ZIP verificado listo para subir a itch.io (release/The-Light-in-the-Darkness-v1.0.0-web-itch.zip)
npm run release:zip

# 6. Ejecutar como aplicación nativa de escritorio en Windows (Electron 1280x720)
npm run desktop:run

# 7. Empaquetar ejecutable Windows (.exe) portable en release/
npm run desktop:pack:win
```

Consulta también:
* 📦 **[Guía de Lanzamiento y Empaquetado](file:///d:/Edged/docs/GUIA_DE_LANZAMIENTO_Y_EMPAQUETADO.md)** (itch.io, GitHub Pages, Vercel/Netlify y Windows `.exe`).
* 🏪 **[Texto Listo para Página de itch.io](file:///d:/Edged/docs/TEXTO_PAGINA_ITCH_IO.md)** (descripción comercial, etiquetas y configuración de viewport `1280×720`).
* 🎼 **[Ficha para Componer los 3 Temas Restantes de la BSO](file:///d:/Edged/docs/FICHA_COMPOSICION_BSO_FALTANTE.md)**.

---

*Proyecto desarrollado con máxima dedicación para dar vida jugable, visual y sonora a la obra original de **Kevin**.*
