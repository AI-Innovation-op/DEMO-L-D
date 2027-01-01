# Guía de Lanzamiento y Empaquetado — *The Light in the Darkness* (v1.0.0)

El proyecto ya está configurado con **rutas portables relativas** (`base: './'` + `resolvePublicAssetUrl()`) y **guardado cruzado unificado 2D ↔ 3D** (`CrossModeSaveBridge`) con exportación de respaldo en JSON.

---

## 1. Publicar en **itch.io** (HTML5 jugable en navegador)
1. Ejecuta en PowerShell dentro de `d:\Edged`:
   ```powershell
   npm run release:zip
   ```
2. Esto compila TypeScript + Vite, valida toda la suite de tests Vitest y genera el paquete listo para subir en:
   `release/The-Light-in-the-Darkness-v1.0.0-web-itch.zip`
3. En itch.io → **Create new project**:
   * **Kind of project**: `HTML`
   * Sube `The-Light-in-the-Darkness-v1.0.0-web-itch.zip` y marca **"This file will be played in the browser"**.
   * **Viewport dimensions**: `1280 × 720` (16:9), activar **Fullscreen button** y **Automatically start on page load**.

---

## 2. Publicar en **GitHub Pages** (automático desde `main`)
El workflow `.github/workflows/deploy-pages.yml` ya está incluido en el repositorio:
1. En GitHub → **Settings → Pages → Build and deployment → Source**, elige **GitHub Actions**.
2. Cada `git push origin main` ejecutará los tests, compilará `dist/` con rutas relativas y publicará automáticamente el juego en `https://<tu-usuario>.github.io/DEMO-L-D/`.

---

## 3. Publicar en **Vercel** o **Netlify**
* **Build command**: `npm run build`
* **Output directory**: `dist`
* No requiere variables de entorno ni configuración adicional.

---

## 4. Generar ejecutable de escritorio **Windows (`.exe`)** con Tauri o Electron
Como `dist/` ya usa rutas relativas `./assets/...` y no depende de servidor backend:

### Opción recomendada (ligera, ~8–15 MB): **Tauri v2**
```powershell
npm run build
npm install -D @tauri-apps/cli
npx tauri init --app-name "The Light in the Darkness" --window-title "The Light in the Darkness" --frontend-dist ../dist --dev-url http://localhost:3000
npx tauri build
```
*(Requiere tener instalado Rust + Visual Studio Build Tools en Windows.)*

### Opción lista para usar con 1 comando (solo Node.js): **Electron (`electron/main.cjs` ya incluido)**
El proyecto ya incluye el lanzador nativo [`electron/main.cjs`](../electron/main.cjs) configurado a `1280×720`, fondo gótico `#0b0714`, pantalla completa con `F11` / `Alt+Enter`, GPU de alto rendimiento y reproducción WebAudio desbloqueada:

```powershell
# Probar la ventana de escritorio directamente en Windows (2D con selector 3D)
npm run desktop:run

# O abrir directamente en el modo 3D HD-2D
npm run desktop:run:3d

# Generar carpeta con ejecutable Windows (.exe) portable en release/TheLightInTheDarkness-win32-x64/
npm run desktop:pack:win
```

---

## 5. Textos de Tienda y Nuevas Composiciones de la BSO
* 🏪 Copia y pega la ficha comercial lista para publicar desde [`docs/TEXTO_PAGINA_ITCH_IO.md`](./TEXTO_PAGINA_ITCH_IO.md).
* 🎼 Consulta [`docs/FICHA_COMPOSICION_BSO_FALTANTE.md`](./FICHA_COMPOSICION_BSO_FALTANTE.md) y [`public/assets/audio/README_AUDIO.md`](../public/assets/audio/README_AUDIO.md) para agregar tus próximas pistas `.mp3` en `src/domain/audio/RealMusicCatalog.ts`.
