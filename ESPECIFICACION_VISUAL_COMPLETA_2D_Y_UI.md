# 🎨 Especificación Maestra de Arte y Activos Visuales — *The Light in the Darkness (Double Blood)*

> **Propósito de este documento**: Guía técnica integral y definitiva para producir **de una sola vez** todos los spritesheets, fondos panorámicos 2.5D, pantallas de carga HD, props interactivos, retratos, iconos y VFX que faltan en el juego para alcanzar **100 % de arte dedicado y original** en los **Actos I al V + Epílogo Jugable (20 Capítulos)**.

---

## ⚙️ 0. Reglas Técnicas Obligatorias del Motor (Leer Antes de Exportar)

El motor corre en **Phaser 3.88 (`1280 × 720 px` Híbrido HD)** con cámara lógica `2x` (`640 × 360 px` de vista sobre escenarios de `1180 × 360 px`):

1. **Formato de Archivo**:
   - **`.png` RGBA de 32 bits** con **fondo 100 % transparente (`alpha = 0`)** en todos los sprites, props, iconos, retratos con marco recortado y VFX.
   - Prohibido incluir cuadrículas grises/blancas de transparencia falsa o halos blancos semi-opacos alrededor del contorno.
   - **Fondos panorámicos (`1180 × 360 px`)** y **Pantallas de carga (`1280 × 720 px` o `1672 × 941 px`)**: `.png` opaco sin transparencia.
2. **Orientación Obligatoria (`MIRANDO A LA DERECHA →`)**:
   - **TODOS** los personajes, aliados, enemigos, jefes, bestias y proyectiles horizontales **DEBEN mirar hacia la DERECHA (`→`) en el archivo `.png` original**.
   - El motor aplica automáticamente `flipX = false` cuando avanzan a la derecha y `flipX = true` cuando miran a la izquierda. Si un sprite se dibuja mirando a la izquierda, caminará de espaldas.
3. **Distribución de Hojas de Animación (*Spritesheets*)**:
   - **Tira horizontal única de 1 sola fila** (`1 × N` celdas, de izquierda a derecha: `frame 0`, `frame 1`, ..., `frame N-1`).
   - **Sin márgenes, sin padding y sin líneas divisorias** entre celdas:
     - `Ancho Total del PNG = Ancho_Celda × Número_de_Frames`
     - `Alto Total del PNG = Alto_Celda`
4. **Punto de Anclaje / Pivote de Suelo (`Origin: x = 50 %, y = 90 %–95 %`)**:
   - La planta de los pies del personaje (o la base del objeto/prop) debe apoyarse siempre centrada horizontalmente en su celda y a **`2–5 px` del borde inferior de la celda**.
   - Mantén esa misma línea de suelo fija en todos los fotogramas de una misma hoja para que el personaje no "tiemble" ni flote sobre su sombra de contacto.
5. **Estilo de Píxel y Filtrado**:
   - **Sprites, Props, Fondos `1180×360` e Iconos `32×32`**: Pixel-art gótico limpio (`1 px = 1 px`), bordes definidos oscuros (`#08050d` / `#140e1f`), sombreado por racimos (*pixel clusters*) de 4–6 tonos por material. El motor los renderiza con **`FilterMode.NEAREST`** (nitidez total).
   - **Portadas e Ilustraciones de Carga (`16:9`)**: Arte digital gótico o pixel-art de alta densidad renderizado con **`FilterMode.LINEAR`**.

---

## 📊 Resumen Global de Producción (Lote Completo)

| Bloque | Categoría | Archivos | Resolución por Unidad | Carpeta en `public/assets/` | Prioridad |
| :---: | :--- | :---: | :--- | :--- | :---: |
| **A** | **Jefes y Sub-Jefes Canónicos (Actos I–V)** | `36` hojas | Celdas de `96×64` a `160×160 px` | `public/assets/enemies/` | 🔴 **MÁXIMA** |
| **B** | **Shalem León + Nuevas Animaciones Héroes/NPCs** | `16` hojas | Celdas de `48×48` a `96×96 px` | `public/assets/characters/` y `enemies/` | 🔴 **MÁXIMA** |
| **C** | **Fondos Panorámicos Jugables 2.5D (Actos I–VI)** | `6` fondos | **`1180 × 360 px`** exactos | `public/assets/backgrounds/` | 🔴 **ALTA** |
| **D** | **Props Canónicos Interactivos (Actos II–VI)** | `16` hojas | Celdas de `48×32` a `160×192 px` | `public/assets/props/` | 🟠 **ALTA** |
| **E** | **Retratos Cuadrados HD Enmarcados** | `8` (+3 HD) | **`256 × 256 px`** | `public/assets/characters/` | 🟠 **MEDIA-ALTA** |
| **F** | **Iconos de Armas, Flechas, Reliquias y Alquimia** | `16` iconos | **`32 × 32 px`** | `public/assets/icons/` | 🟡 **MEDIA** |
| **G** | **Efectos Visuales (VFX) de Combate Avanzado** | `8` hojas | Celdas de `48×16` a `128×128 px` | `public/assets/vfx/` | 🟡 **MEDIA** |
| **H** | **Ilustraciones `16:9` de Carga y Cinemáticas** | `6` láminas | **`1280 × 720 px`** (o `1672 × 941 px`) | `public/assets/loading/` | 🟢 **COMPLEMENTO** |

---

## 🎨 Paleta Maestra de Referencia (HEX)

| Rol Visual | HEX Principal | HEX Sombra | HEX Brillo / Emisivo | Uso en Arte |
| :--- | :---: | :---: | :---: | :--- |
| **Obsidiana & Noche** | `#141219` | `#06040b` | `#2e2940` | Piedra húmeda, contornos interiores, armaduras negras. |
| **Oro Inquisitorial / Solar** | `#d4af37` | `#7a5917` | `#fff099` | Marcos, armadura de Vane y Malphas, filos sagrados. |
| **Fuego de Pira & Escoria** | `#ff5511` | `#7d140d` | `#ffd27d` | Crisol del Campanario, brasas, martillo de fundición. |
| **Amatista del Sauce Negro** | `#9b42f5` | `#2d114d` | `#eeb8ff` | Magia de Khaterine, savia del Sauce, espejos de Alaric. |
| **Luz Argéntea & Primer Alba** | `#b5d4ff` | `#4f6c96` | `#fff8dc` | Aura de Elowen, mitad luminosa de *Alba Gris*, flores del alba. |
| **Fuego Espectral Cripta** | `#00e5ff` | `#0a4c66` | `#b8ffff` | Pebeteros de almas, flecha de plata, ojos de penitentes. |
| **Sol Negro (Astaroth)** | `#ff2277` | `#12041a` | `#ff99cc` | Corona del eclipse abisal, meteoros y grietas gravitatorias. |

---

## 👹 BLOQUE A — Jefes y Sub-Jefes Canónicos (36 Hojas en `public/assets/enemies/`)

> **Nota**: Madre Morwenna (Fase 1 `96×96` y Fase 2 `128×128`, 10 hojas) **ya está completa**. Estas 36 hojas dotan de arte 100 % propio a los demás jefes y sub-jefes del juego (todos mirando a la **derecha `→`**).

### A.1. Jefe Acto II (Campanario del Sur): *El Guardián del Crisol de Bronce*
- **Diseño**: Coloso herrero del Santo Oficio con delantal de cuero y placas remachadas (`#221a18`), yelmo de fundición de bronce (`#8b6508`) con ranura ocular incandescente (`#ff3300`), válvula de caldera en el pecho y gran martillo con núcleo de escoria líquida (`#ff5511`).
- **Celda**: `112 × 112 px` (pies apoyados en `y = 106 px`).

| Archivo (`public/assets/enemies/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Acción Fotograma a Fotograma |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `crucible_guardian_idle.png` | `112×112` | 6 | **`672 × 112 px`** | 8 | Sí | Respiración pesada de fuelle; humo y chispas por visera y pecho. |
| `crucible_guardian_walk.png` | `112×112` | 6 | **`672 × 112 px`** | 8 | Sí | Marcha pesada arrastrando el martillo incandescente. |
| `crucible_guardian_hammer_slam.png` | `112×112` | 7 | **`784 × 112 px`** | 12 | No | Alza el martillo a dos manos (frames 1–3) y aplasta el suelo salpicando lava (4–7). |
| `crucible_guardian_slag_burst.png` | `112×112` | 8 | **`896 × 112 px`** | 12 | No | Abre la rejilla pectoral y expulsa una erupción radial de escoria fundida. |
| `crucible_guardian_stun.png` | `112×112` | 4 | **`448 × 112 px`** | 8 | Sí | De rodillas, martillo trabado en el suelo, válvula del pecho abierta brillando. |
| `crucible_guardian_death.png` | `112×112` | 8 | **`896 × 112 px`** | 10 | No | Su fuego interno se apaga en ceniza gris y la armadura de bronce se desploma. |

### A.2. Jefe Acto III (Gran Puente de Piedra): *Capitán Áureo Vane — El Escudo de Torre*
- **Diseño**: Comandante paladín del Cáliz Solar con armadura de placas de oro bruñido (`#d4af37`), capa y tabardo blanco marfil (`#f2efe9`) con sol radiante, yelmo emplumado, **Escudo de Torre rectangular monumental** al frente y mandoble solar (`#ffea77`).
- **Celda**: `96 × 96 px` (pies apoyados en `y = 91 px`).

| Archivo (`public/assets/enemies/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Acción Fotograma a Fotograma |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `captain_vane_guard_idle.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | Postura de muralla tras su gran escudo de torre con reflejo dorado. |
| `captain_vane_march.png` | `96×96` | 6 | **`576 × 96 px`** | 10 | Sí | Paso militar firme manteniendo el escudo cerrado al frente. |
| `captain_vane_shield_bash.png` | `96×96` | 6 | **`576 × 96 px`** | 14 | No | Carga frontal con el escudo de torre despidiendo onda de choque dorada. |
| `captain_vane_verdict_slash.png` | `96×96` | 7 | **`672 × 96 px`** | 14 | No | Desplaza el escudo y lanza un gran corte en arco con el mandoble *Falso Veredicto*. |
| `captain_vane_shield_break_stun.png` | `96×96` | 5 | **`480 × 96 px`** | 10 | No | Su brazo del escudo se abre violentamente tras un Parry/Golpe Pesado, pecho expuesto. |
| `captain_vane_death.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | No | Cae sobre una rodilla clavando el mandoble mientras el escudo cae de plano. |

### A.3. Jefe Acto IV (Salón de los Espejos, Londinium): *Rex Malphas (Rey Alaric)*
- **Diseño**: Antiguo maestro del Sauce Negro convertido en monarca astral: armadura ceremonial áurea (`#d4af37`), manto imperial carmesí (`#7a0b1e`) flotando sin gravedad, corona rota de 5 puntas, estoque/mandoble real envuelto en humo púrpura (`#b84dff`) y halo de reloj astral detrás.
- **Celda**: `112 × 112 px` (pies/levitación baja en `y = 104 px`).

| Archivo (`public/assets/enemies/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Acción Fotograma a Fotograma |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `malphas_astral_idle.png` | `112×112` | 6 | **`672 × 112 px`** | 8 | Sí | Porte regio; manto ondulando y anillo astral girando lento tras su espalda. |
| `malphas_solar_combo.png` | `112×112` | 8 | **`896 × 112 px`** | 14 | No | Doble estocada veloz de oro y humo seguida de corte vertical violeta. |
| `malphas_phase2_transform.png` | `112×112` | 8 | **`896 × 112 px`** | 12 | No | Alza la mano quebrando el espacio; se enciende el halo completo de la *Ley del Deseo*. |
| `malphas_ley_del_deseo_warp.png` | `112×112` | 8 | **`896 × 112 px`** | 16 | No | Se disuelve en espejismo dorado/violeta (1–4) y reaparece asestando un tajo espacial (5–8). |
| `malphas_stun.png` | `112×112` | 4 | **`448 × 112 px`** | 8 | Sí | Se lleva una mano al rostro viendo sus reflejos rotos; corona chisporroteando. |
| `malphas_death.png` | `112×112` | 8 | **`896 × 112 px`** | 8 | No | Cae de rodillas; la corona maldita rueda por el mármol disipando el humo púrpura. |

### A.4. Titán Final Acto V (Catedral Invertida): *Astaroth — Padre de las Cenizas y Sol del Abismo*
- **Diseño**: Serafín abisal titánico de obsidiana agrietada (`#09040f`), **seis alas** de ceniza estelar, rostro escultural sin ojos con corona de prominencias solares y un **Sol Negro eclipsado** (`#050208` bordeado de `#ff2277` y `#ffd700`) incrustado en el torso abierto.
- **Celda**: `160 × 160 px` (base de levitación sobre `y = 148 px`).

| Archivo (`public/assets/enemies/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Acción Fotograma a Fotograma |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `astaroth_cosmic_idle.png` | `160×160` | 6 | **`960 × 160 px`** | 8 | Sí | Levitación majestuosa; las 6 alas respiran y el anillo del Sol Negro pulsa. |
| `astaroth_meteor_storm.png` | `160×160` | 8 | **`1280 × 160 px`** | 12 | No | Abre sus brazos al vacío invocando meteoros de ceniza y plasma magenta. |
| `astaroth_black_sun_burst.png` | `160×160` | 8 | **`1280 × 160 px`** | 14 | No | El Sol Negro contrae la luz hacia adentro (1–4) y detona una onda gravitatoria (5–8). |
| `astaroth_core_exposed_stun.png` | `160×160` | 4 | **`640 × 160 px`** | 8 | Sí | Las costillas de obsidiana se abren dejando el núcleo del eclipse vulnerable. |
| `astaroth_purified_collapse.png` | `160×160` | 8 | **`1280 × 160 px`** | 10 | No | Atravesado por *Alba Gris*: una línea diagonal blanco-dorada parte la sombra en luz. |
| `astaroth_dawn_birth.png` | `160×160` | 6 | **`960 × 160 px`** | 8 | Sí | Las cenizas se disipan dejando ascender una esfera cálida de luz del Primer Amanecer. |

### A.5. Sub-Jefes de Exploración (Criptas de San Jude y Bosque del Sauce Negro)
*(Usados en incursiones de mazmorra / sub-sectores expandidos de Acto I–II)*

| Archivo (`public/assets/enemies/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Personaje y Acción |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `inquisitor_idle.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | *Inquisidor Caído*: armadura negra, sombrero piramidal, maza y escudo con llama violeta. |
| `inquisitor_walk.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | Marcha acorazada con escudo gótico al frente. |
| `inquisitor_shield_block.png` | `96×96` | 4 | **`384 × 96 px`** | 12 | No | Bloqueo pesado absorbiendo golpe con chispas amatistas. |
| `inquisitor_mace_swing.png` | `96×96` | 6 | **`576 × 96 px`** | 14 | No | Barrido horizontal con maza de púas. |
| `inquisitor_holy_slam.png` | `96×96` | 8 | **`768 × 96 px`** | 12 | No | Martillazo contra el suelo liberando anillo de maldición. |
| `inquisitor_stun_death.png` | `96×96` | 6 | **`576 × 96 px`** | 10 | No | Aturdimiento (1–2) y desplome de la armadura hueca en ceniza (3–6). |
| `root_prowler_patrol.png` | `96×64` | 6 | **`576 × 64 px`** | 10 | Sí | *Acechador de Raíces*: lobo colosal de raíces negras y savia púrpura (`#bb44ff`). |
| `root_prowler_alert.png` | `96×64` | 4 | **`384 × 64 px`** | 10 | No | Rugido encendiendo las espinas dorsales bioluminiscentes. |
| `root_prowler_run.png` | `96×64` | 6 | **`576 × 64 px`** | 14 | Sí | Galope veloz soltando hojas negras y esporas. |
| `root_prowler_pounce.png` | `96×64` | 6 | **`576 × 64 px`** | 14 | No | Salto depredador con zarpas extendidas. |
| `root_prowler_stun.png` | `96×64` | 4 | **`384 × 64 px`** | 8 | Sí | Aturdido / ardiendo por vulnerabilidad al fuego fatuo. |
| `root_prowler_death.png` | `96×64` | 6 | **`576 × 64 px`** | 10 | No | Se desmorona en corteza seca y esporas violetas. |

---

## 🦁 BLOQUE B — Shalem León Abismal + Héroes, Aliados y Guardia Solar (16 Hojas)

Estas hojas completan las transformaciones y mecánicas nuevas que ya están programadas en el juego (combo de 3 golpes, *Alba Gris*, *Shalem León* del Cap. XX, flechas elementales, Martín/Tobías y Elowen en el Primer Amanecer):

| Archivo (`public/assets/...`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Diseño y Acción (Mirando a la Derecha `→`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `characters/shalem_lion_idle.png` | `96×96` | 6 | **`576 × 96 px`** | 10 | Sí | **Shalem Forma Verdadera (Cap. XX)**: gran león de pelaje negro obsidiana, melena de llamas violeta-doradas y ojos `#ffd700`. |
| `characters/shalem_lion_pounce.png` | `96×96` | 6 | **`576 × 96 px`** | 14 | No | Salto feroz del León Abismal desgarrando con garras de luz dorada y sombra. |
| `characters/shalem_lion_roar.png` | `96×96` | 6 | **`576 × 96 px`** | 12 | No | Rugido soberano al romper su contrato milenario, expandiendo ondas áureas. |
| `characters/thomas_combo_slash_2.png` | `64×64` | 5 | **`320 × 64 px`** | 15 | No | **Golpe 2 del Combo 3x**: revés ascendente diagonal de izquierda a derecha con chispas negras y oro. |
| `characters/thomas_alba_gris_idle.png` | `64×64` | 6 | **`384 × 64 px`** | 8 | Sí | Thomas sosteniendo *Alba Gris* (hoja mitad luz celeste-dorada `#b5d4ff`, mitad fuego negro `#73299e`). |
| `characters/thomas_alba_gris_slash.png` | `64×64` | 8 | **`512 × 64 px`** | 16 | No | Gran tajo biseccionado de *Alba Gris* con doble estela de amanecer y penumbra. |
| `characters/thomas_throw_flask.png` | `64×64` | 6 | **`384 × 64 px`** | 14 | No | Lanzamiento parabólico de Frasco de Fuego Sagrado (`#ff7722`). |
| `characters/khaterine_echo_vortex.png` | `96×96` | 8 | **`768 × 96 px`** | 16 | No | Danza giratoria `360°` con las hojas gemelas *Colmillo del Sauce Negro* y silueta espectral de su madre Lyra. |
| `characters/khaterine_shoot_fire.png` | `64×64` | 6 | **`384 × 64 px`** | 14 | No | Disparo con arco del Sauce Negro envuelto en llamas naranjas (*Fuego Fatuo*). |
| `characters/khaterine_shoot_silver.png` | `64×64` | 6 | **`384 × 64 px`** | 14 | No | Disparo consagrado con destello cian/plata rompe-escudos (*Plata Bendita*). |
| `characters/elowen_dawn_idle.png` | `48×48` | 6 | **`288 × 48 px`** | 8 | Sí | **Epílogo Cap. XX**: Elowen sin cadenas ni manchas de ceniza, vestido limpio azul alba y lino blanco, brisa suave y flor blanca en las manos. |
| `characters/npc_martin_prisoner.png` | `48×48` | 4 | **`192 × 48 px`** | 8 | Sí | **Martín el Herrero** (Acto III, Gran Puente): complexión robusta, delantal de cuero quemado, martillo corto tras ser liberado. |
| `characters/npc_martin_attack.png` | `64×64` | 5 | **`320 × 64 px`** | 12 | No | Martín ayudando en combate en el Puente con un golpe pesado de herrero. |
| `characters/npc_tobias_acolyte.png` | `48×48` | 4 | **`192 × 48 px`** | 8 | Sí | **Tobías el Joven Monaguillo** (Acto III): sotana gris remendada sosteniendo farol junto a los refugiados. |
| `enemies/sun_paladin_patrol.png` | `64×64` | 6 | **`384 × 64 px`** | 10 | Sí | **Guardia Áureo de Londinium** (Actos III–IV): coraza dorada, capa blanca y alabarda solar. |
| `enemies/sun_paladin_slash.png` | `64×64` | 6 | **`384 × 64 px`** | 14 | No | Estocada y barrido frontal con alabarda solar dorada. |

---

## 🏰 BLOQUE C — Fondos Panorámicos Jugables 2.5D (`1180 × 360 px` en `public/assets/backgrounds/`)

El mundo jugable 2D mide exactamente **`1180 × 360 px`** (`WORLD_2D.WIDTH = 1180`, `WORLD_2D.HEIGHT = 360`). Para que los personajes, NPCs y props encajen al milímetro con la física 2.5D ya programada, **respeta estas cotas verticales en los 6 fondos**:

```text
y = 0 .. 202 px   -> Cielo, arquitectura, fachadas, vitrales, árboles y horizonte lejano.
y = 184 .. 202 px -> Terraza elevada caminable en x = 170..415 px (Colina del Viejo Roble en Acto I/VI y Celda de Sal en Acto II).
y = 202 .. 330 px -> Calzada / suelo caminable en perspectiva 2.5D (adoquines, losas de puente o mármol).
y = 330 .. 360 px -> Borde inferior oscuro del pavimento (donde se asienta la brújula gótica del HUD).
```

| Archivo (`public/assets/backgrounds/`) | Tamaño Exacto | Zonas Horizontales (`x: 0 → 1180 px`) a Componer en el Panorama |
| :--- | :---: | :--- |
| `bg_oakhaven.png` | **`1180 × 360 px`** | **Acto I (Noche de Niebla y Luna)**: `x: 0–235` Parroquia gótica de San Jude (rosetón y vitrales cálidos) · `x: 235–435` Colina elevada del Viejo Roble centenario bajo rayo lunar · `x: 435–680` Plaza de casas Tudor y espacio para la Gran Pira · `x: 680–1180` Verja, cementerio con cipreses y cripta gótica al extremo derecho. |
| `bg_belltower.png` | **`1180 × 360 px`** | **Acto II (Campanario y Granero Quemado)**: `x: 0–190` Ruinas tiznadas del Granero del Sur con vigas humeantes · `x: 170–300` Terraza elevada de piedra para la Celda de Sal · `x: 300–1180` Interior ciclópeo del Campanario con arcos ojivales, engranajes de bronce, rosetón quebrado y fragua del Crisol al fondo. |
| `bg_bridge.png` | **`1180 × 360 px`** | **Acto III (Gran Puente de Piedra bajo Tormenta)**: Viaducto monumental sobre el río Támesis nocturno; pretil de sillería con almenas y gárgolas a lo largo de `y = 175–206`, arcos reflejados en el agua brumosa, siluetas lejanas de barcazas y las murallas doradas de Londinium creciendo hacia `x = 950–1180`. |
| `bg_londinium.png` | **`1180 × 360 px`** | **Acto IV (Salón de los Espejos — Ciudadela Dorada)**: Galería palaciega de mármol veteado oscuro, columnas corintias estriadas con capiteles de oro, altos ventanales ojivales con vitrales ámbar/azul, tapices del Cáliz Solar, alfombra imperial carmesí en la calzada (`y = 225–305`) y estrado real en `x = 920–1180`. |
| `bg_cathedral.png` | **`1180 × 360 px`** | **Acto V (La Catedral Invertida — Sol del Abismo)**: Vacío cósmico púrpura/obsidiana donde cuelgan del techo agujas góticas, arbotantes y vitrales rotos boca abajo; en `x = 590, y = 78` arde el **Sol Negro eclipsado** con anillo magenta; abajo (`y = 204–330`), calzada suspendida de losas fracturadas con grietas luminosas. |
| `bg_oakhaven_dawn.png` | **`1180 × 360 px`** | **Escenario 6 (Epílogo — El Primer Amanecer)**: Misma arquitectura de `bg_oakhaven.png` redimida bajo un cielo matutino oro-rosado y violeta suave; sol naciente en `x = 640`, Parroquia de San Jude iluminada por luz cálida, Colina del Viejo Roble cubierta de hierba verde fresca y brotes blancos, sin humo ni piras. |

---

## 🏛️ BLOQUE D — Props Canónicos Interactivos y Animados (16 Hojas en `public/assets/props/`)

> Los 11 props base del Acto I (`prop_barrel`, `prop_parish_crate`, `prop_street_lamp`, `prop_sanctuary_cross`, `prop_sanctuary_altar`, `prop_great_pyre`, `prop_cemetery_gate`, `prop_celtic_gravestone`, `prop_monumental_sarcophagus`, `prop_soul_brazier`, `prop_mausoleum_facade`) **ya existen**. Estos 16 props visten todos los eventos canónicos nuevos:

| Archivo (`public/assets/props/`) | Celda | Frames | Tamaño PNG Final | FPS | Loop | Uso en el Juego y Estados |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `prop_burned_barn_slab.png` | `64×48` | 3 | **`192 × 48 px`** | 8 | No | **Acto II (Cap. VIII — Losa del Granero)**: Frame 0 losa de piedra tiznada cerrada con runa tenue; Frame 1 losa desplazada revelando el **chal gris de Lyra y las dagas Colmillo del Sauce** brillando; Frame 2 hueco abierto tras recoger la reliquia. |
| `prop_salt_cage_elowen.png` | `80×96` | 4 | **`320 × 96 px`** | 6 | Sí | **Acto II (Cap. VII — Celda de Sal)**: Jaula gótica de hierro con círculo de sal blanca en la base y el *Pájaro de Madera* emitiendo destellos argénteos. |
| `prop_bronze_bell.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | **Acto II**: Gran campana de bronce inquisitorial oscilando con ondas sonoras doradas. |
| `prop_crucible_furnace.png` | `128×128` | 6 | **`768 × 128 px`** | 8 | Sí | **Acto II**: Horno central del Crisol con boca de hierro y río de bronce líquido burbujeando. |
| `prop_prisoner_wagon.png` | `128×80` | 4 | **`512 × 80 px`** | 6 | Sí | **Acto III (Gran Puente)**: Carreta de madera y barrotes donde están retenidos los refugiados, con farol meciéndose bajo la lluvia. |
| `prop_heretic_cross_brazier.png` | `64×96` | 4 | **`256 × 96 px`** | 8 | Sí | **Acto III**: Poste/cruz del Camino de los Herejes con brasero ardiente al pie. |
| `prop_illusion_mirror.png` | `64×112` | 6 | **`384 × 112 px`** | 8 | No | **Acto IV (Cap. XV — 3 Espejos Venecianos de la Culpa)**: Frames 0–3 espejo alto de marco barroco dorado con superficie astral violeta ondulante (`loop` mientras intacto); Frame 4 estallido de cristal; Frame 5 marco con cristales quebrados oscuros. |
| `prop_narcotic_brazier_gold.png` | `40×56` | 4 | **`160 × 56 px`** | 10 | Sí | **Acto IV**: Pebetero imperial de oro con humo narcótico ámbar/púrpura (Frames 0–2 encendido, Frame 3 destruido). |
| `prop_astral_throne.png` | `128×128` | 6 | **`768 × 128 px`** | 8 | Sí | **Acto IV**: Trono de mármol blanco, oro y terciopelo carmesí de Rex Malphas con grieta dimensional detrás. |
| `prop_communion_altar_dawn.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | **Acto V (Cap. XX — Altar de la Comunión)**: Pedestal partido entre obsidiana y luz donde flota la *Gota de Luz Divina* para forjar *Alba Gris*. |
| `prop_dawn_white_flowers.png` | `48×32` | 4 | **`192 × 32 px`** | 6 | Sí | **Epílogo (Cap. XX — Flores del Alba)**: Racimo pixel-art de flores blancas con centro dorado meciéndose suavemente en la hierba del Viejo Roble. |
| `prop_golden_dawn_arch.png` | `96×128` | 4 | **`384 × 128 px`** | 8 | Sí | **Epílogo (Cap. XX — Portal de Créditos)**: Arco gótico cubierto de hiedra y rayos solares dorados al extremo este de Oakhaven. |
| `prop_elowen_cauldron.png` | `64×64` | 6 | **`384 × 64 px`** | 8 | Sí | **Alquimia**: Caldero de bronce sobre leña con bálsamo esmeralda (`#2ecc71`) burbujeando. |
| `prop_spike_trap.png` | `64×32` | 4 | **`256 × 32 px`** | 12 | No | **Criptas**: Rejilla de suelo (0 inactiva, 1 chispas de aviso, 2–3 estacas desplegadas). |
| `prop_sister_altar.png` | `96×96` | 6 | **`576 × 96 px`** | 8 | Sí | **Bosque del Sauce**: Altar circular de las Nueve Hermanas con runas amatistas. |
| `prop_great_black_willow.png` | `160×192` | 4 | **`640 × 192 px`** | 6 | Sí | **Bosque del Sauce**: Árbol sagrado monumental de ramas lloronas violetas y raíces arqueadas. |

---

## 🖼️ BLOQUE E — Retratos Cuadrados HD para HUD, Diálogos y Códice (`256 × 256 px` en `public/assets/characters/`)

Se usan en el medallón vivo del HUD, en `CharacterDialogueScene` (`[C]` / `[E]`) y en el Códice (`[P]`). Estilo: busto `3/4` en pixel-art de alta definición sobre fondo oscuro atmosférico con iluminación dramática lateral.

| Archivo (`public/assets/characters/`) | Tamaño | Estado | Descripción Visual del Busto (`256 × 256 px`) |
| :--- | :---: | :---: | :--- |
| `portrait_shalem_lion.png` | **`256 × 256 px`** | 🆕 Nuevo | Shalem en su forma verdadera de **León Abismal**: testa leonina negra, melena de fuego violeta y oro, mirada dorada sabia e imponente. |
| `portrait_crucible_guardian.png` | **`256 × 256 px`** | 🆕 Nuevo | Yelmo remachado de bronce del Guardián del Crisol escupiendo brasa naranja por la visera. |
| `portrait_captain_vane.png` | **`256 × 256 px`** | 🆕 Nuevo | Capitán Áureo Vane con yelmo solar emplumado, rostro severo y borde de su escudo de torre dorado. |
| `portrait_morwenna_phase2.png` | **`256 × 256 px`** | 🆕 Nuevo | Madre Morwenna desatada: corona de espinas candente, ojos blancos de fuego y plumas de ceniza ardiente. |
| `portrait_inquisitor.png` | **`256 × 256 px`** | 🆕 Nuevo | Inquisidor Caído de San Jude: sombrero piramidal negro sobre máscara de calavera de hierro con ojos rubí. |
| `portrait_root_prowler.png` | **`256 × 256 px`** | 🆕 Nuevo | Fauces lupinas de raíz negra con venas y ojos bioluminiscentes púrpura. |
| `portrait_martin_tobias.png` | **`256 × 256 px`** | 🆕 Nuevo | El herrero Martín junto al joven monaguillo Tobías iluminados por un farol bajo la lluvia del puente. |
| `portrait_lyra_echo.png` | **`256 × 256 px`** | 🆕 Nuevo | Eco espiritual de **Lyra** (madre de Khaterine): capucha gris del Sauce Negro y sonrisa serena translúcida en tonos amatista. |
| `portrait_elowen.png` | **`256 × 256 px`** | 🔄 Mejora HD | *(Actualmente `96×96`)* Redibujar/escalar a `256×256` para igualar nitidez con Thomas, Khaterine y Shalem (`256×256`). |
| `portrait_morwenna.png` | **`256 × 256 px`** | 🔄 Mejora HD | *(Actualmente `96×96`)* Versión `256×256` de alta densidad de la Abadesa Morwenna en Fase 1. |
| `portrait_malphas.png` | **`256 × 256 px`** | 🔄 Mejora HD | *(Actualmente `96×96`)* Versión `256×256` de Rex Malphas (Rey Alaric) con corona quebrada y manto real. |

---

## 💎 BLOQUE F — Iconos Pixel-Art para HUD, Arsenal y Códice (`32 × 32 px` en `public/assets/icons/`)

Todos de **`32 × 32 px`** con fondo transparente y silueta clara con borde exterior oscuro de `1 px` (se muestran en el HUD `1280×720` y en las tarjetas del Arsenal):

| Archivo (`public/assets/icons/`) | Tamaño | Uso Directo en Interfaz | Diseño Pixel-Art (`32 × 32 px`) |
| :--- | :---: | :--- | :--- |
| `icon_weapon_short_sword.png` | **`32 × 32 px`** | HUD & Arsenal #1 | *Espada Corta del Monaguillo*: hoja recta de acero con guarda sencilla de bronce y ascua tenue. |
| `icon_oakhaven_lament.png` | **`32 × 32 px`** | HUD & Arsenal #2 | *Lamento de Oakhaven*: incensario/badajo de bronce encadenado despidiendo brasa carmesí. |
| `icon_willow_fang_daggers.png` | **`32 × 32 px`** | HUD & Arsenal #3 | *Colmillo del Sauce Negro*: dos hojas curvas gemelas cruzadas con filo violeta y cinta del chal gris de Lyra. |
| `icon_false_verdict.png` | **`32 × 32 px`** | HUD & Arsenal #4 | *Falso Veredicto*: mandoble solar pesado de oro bruñido con una grieta oscura atravesando el pomo. |
| `icon_shattered_crown.png` | **`32 × 32 px`** | HUD & Arsenal #5 | *Espejismo de Oro y Humo*: estoque real dorado rodeado por media corona rota y volutas púrpuras. |
| `icon_dawn_grey_sword.png` | **`32 × 32 px`** | HUD & Arsenal #6 | *Alba Gris (Espada de la Elección)*: espada biseccionada mitad luz celeste/oro, mitad fuego negro abisal. |
| `icon_arrow_abyssal.png` | **`32 × 32 px`** | HUD Khaterine `[R]` #1 | *Flecha Perforante Abisal*: punta de plasma amatista con plumas negras de cuervo. |
| `icon_arrow_fire.png` | **`32 × 32 px`** | HUD Khaterine `[R]` #2 | *Flecha de Fuego Fatuo*: punta ardiente envuelta en llama naranja-dorada. |
| `icon_arrow_silver.png` | **`32 × 32 px`** | HUD Khaterine `[R]` #3 | *Flecha de Plata Bendita*: punta de plata reluciente con destello cian rompe-escudos. |
| `icon_carved_willow_bird.png` | **`32 × 32 px`** | Reliquia Cap. II / VII | *Pájaro de Madera de Sauce*: pequeña ave tallada en pino con tira de lino blanco y luz argéntea. |
| `icon_inquisition_seal.png` | **`32 × 32 px`** | Reliquia Cap. V | *Sello de la Inquisición Caída*: medallón de hierro negro y cera púrpura partida. |
| `icon_first_dawn_albion.png` | **`32 × 32 px`** | Reliquia Cap. XX | *Flor y Sol del Primer Amanecer*: flor blanca de Oakhaven bajo un sol dorado naciente. |
| `icon_holy_fire_flask.png` | **`32 × 32 px`** | Arrojadizo `[T]` | *Frasco de Fuego Sagrado*: redoma esférica de vidrio con líquido ígneo y mecha encendida. |
| `icon_prophecy_tablet.png` | **`32 × 32 px`** | Códice / Profecía | *Tablilla de la Profecía Original*: losa de piedra antigua grabada con escritura dorada. |
| `icon_herb_silverleaf.png` | **`32 × 32 px`** | Alquimia | *Hoja de Plata*: brote de tres hojas plateadas luminosas. |
| `icon_essence_willow_blood.png` | **`32 × 32 px`** | Alquimia | *Savia del Sauce Negro*: gota cristalina ámbar y violeta. |

---

## ✨ BLOQUE G — Efectos Visuales (VFX) de Combate Avanzado (8 Hojas en `public/assets/vfx/`)

Todos en tira horizontal `1 × N` con fondo `100 %` transparente (los proyectiles apuntan hacia la **derecha `→`**):

| Archivo (`public/assets/vfx/`) | Celda | Frames | Tamaño PNG Final | FPS | Descripción del Efecto |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `fx_alba_gris_bisect.png` | `128×128` | 8 | **`1024 × 128 px`** | 18 | Gran media luna de tajo dual: mitad superior luz celeste-dorada, mitad inferior llama negra-violeta. |
| `fx_arrow_fire_trail.png` | `64×32` | 4 | **`256 × 32 px`** | 16 | Flecha horizontal de *Fuego Fatuo* (`→`) con estela viva de brasas naranjas. |
| `fx_arrow_silver_trail.png` | `64×32` | 4 | **`256 × 32 px`** | 16 | Flecha horizontal de *Plata Bendita* (`→`) con destello cruciforme cian/blanco. |
| `fx_dagger_vortex_echo.png` | `128×128` | 8 | **`1024 × 128 px`** | 18 | Remolino `360°` de hojas curvas violetas y plumas oscuras (*Eco del Aquelarre*). |
| `fx_slag_eruption.png` | `96×64` | 6 | **`576 × 64 px`** | 14 | Charco burbujeante y salpicadura de escoria fundida naranja del Guardián del Crisol. |
| `fx_shield_shatter_gold.png` | `96×96` | 6 | **`576 × 96 px`** | 16 | Explosión de fragmentos dorados al quebrar la guardia del escudo de torre del Capitán Vane. |
| `fx_astral_time_warp.png` | `128×128` | 8 | **`1024 × 128 px`** | 16 | Esfera/reloj astral dorado y púrpura que implosiona (*Espejismo de Rex Malphas*). |
| `fx_black_sun_collapse.png` | `128×128` | 8 | **`1024 × 128 px`** | 16 | Anillo de eclipse negro y magenta que atrae partículas y estalla (*Astaroth*). |

---

## 🌅 BLOQUE H — Ilustraciones `16:9` HD de Carga y Cinemáticas (`public/assets/loading/`)

Actualmente existen 4 ilustraciones `1672 × 941 px` (`shalem-opening.png`, `oakhaven-aftermath.png`, `road-to-londinium.png`, `londinium-gates.png`). Con estas **6 láminas `16:9` (`1280 × 720 px` o `1672 × 941 px`)**, cada transición de acto y final tendrá su propia pintura sin reutilizar ninguna imagen:

| Archivo (`public/assets/loading/`) | Resolución Recomendada (`16:9`) | Escena / Transición donde se Muestra |
| :--- | :---: | :--- |
| `belltower-crucible.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Carga Acto II**: Elowen en la celda de sal de lo alto del Campanario liberando su pájaro de madera hacia la noche lluviosa mientras abajo arde la fragua de bronce. |
| `inverted-cathedral-abyss.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Carga Acto V**: Thomas, Khaterine y Shalem al borde de la calzada flotante frente a la Catedral Invertida suspendida bajo el gigantesco Sol Negro eclipsado. |
| `first-dawn-oakhaven.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Carga Epílogo (Escenario 6) y Victoria Canon**: El primer sol cálido en 18 años amaneciendo sobre la Colina del Viejo Roble cubierta por 16 flores blancas, con Thomas y Elowen mirando el horizonte. |
| `eclipse-of-ash-ending.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Final Alternativo (Cap. XX — Eclipse de Ceniza)**: Oakhaven congelado bajo nieve de ceniza gris perpetua y el trono hueco bajo el Sol Negro. |
| `san-jude-crypts.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Criptas de San Jude**: Bóvedas subterráneas iluminadas por pebeteros de fuego cian y sarcófagos góticos. |
| `black-willow-forest.png` | **`1672 × 941 px`** (o `1280 × 720`) | **Bosque del Sauce Negro**: El colosal Sauce Negro bioluminiscente rodeado por los nueve menhires del aquelarre de Lyra. |

---

## ✅ Checklist de Activos Que YA Están Listos (No Necesitas Rehacerlos)

- **Thomas (15 hojas `64×64`)**: `idle`, `walk`, `run`, `slash_light`, `slash_heavy`, `guard`, `parry`, `dodge`, `throw_sword`, `hurt`, `death`, `finisher`, `unarmed_idle`, `punch_light`, `punch_heavy`.
- **Khaterine (10 hojas `64×64`)**: `idle`, `walk`, `run`, `aim`, `shoot_light`, `shoot_heavy`, `ward`, `dodge`, `hurt`, `death`.
- **Shalem Gato (4 hojas `32×32`), Elowen (3 hojas `48×48`), Padre Cedric (2 hojas `48×48`)**.
- **Enemigos Acto I (21 hojas)**: Sabueso de Ceniza (`6`), Cultista (`5`), Flagelante (`5`), Esqueleto Penitente (`5`).
- **Madre Morwenna Fase 1 y Fase 2 (10 hojas `96×96` y `128×128`)**.
- **Props Base Acto I (11 hojas)** y **VFX Base Acto I (11 hojas)** + **14 Iconos Base (`32×32`)** + **Portada `title_cover.png` (`1678×937`)**.
