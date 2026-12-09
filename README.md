# Mi Música

Reproductor local de música y video para Android (Expo SDK 54 · React Native 0.81 · expo-router).
Todo funciona en el teléfono: no hay servidor, cuentas ni base de datos. Los datos (favoritos,
playlists, orden, carpetas) se guardan en el propio dispositivo con AsyncStorage.

## Estructura

```
app/(tabs)/index.tsx      Biblioteca: lista, filtros, cola, reproductor de audio y video, modo coche
app/(tabs)/favorites.tsx  Favoritos y su orden
app/(tabs)/settings.tsx   Carpetas, reglas por carpeta, pistas ocultas, temas, temporizador, importar
lib/music-library.tsx     Estado de la biblioteca y acceso a archivos (escaneo, carpetas, importación)
lib/accent-theme.tsx      Temas de color
lib/video-controls.ts     Lógica pura del reproductor de video (con pruebas)
lib/swipe-delete.ts       Lógica pura del gesto de borrar (con pruebas)
app.config.ts             Nombre, ID del paquete, permisos y plugins nativos
eas.json                  Perfiles de compilación (APK de prueba / AAB para Play Store)
```

## Desarrollo

```bash
pnpm install
pnpm start        # abre Expo; la vista web (tecla w) usa pistas de demostración
pnpm check        # TypeScript
pnpm lint
pnpm test
```

Nota: el reproductor usa módulos nativos (expo-audio, expo-video, media-library). En Expo Go
algunas funciones no van; pruébalo con la APK.

## Generar la APK

### Opción A · EAS Build (recomendada; compila en la nube de Expo)

1. Crea una cuenta gratuita en https://expo.dev
2. En la carpeta del proyecto:
   ```bash
   npm i -g eas-cli
   eas login
   eas init            # vincula el proyecto; si te pide un projectId, pégalo en app.config.ts → extra.eas.projectId
   pnpm build:apk      # = eas build -p android --profile preview
   ```
3. Al terminar (10–20 min), EAS te da un enlace/QR para descargar la APK.

Para Play Store usa `pnpm build:aab` (genera .aab firmado; EAS guarda la clave de firma por ti).

### Opción B · GitHub Actions (sin cuenta de Expo)

1. Sube el proyecto a un repositorio de GitHub (rama `main`).
2. Ve a **Actions → Android APK → Run workflow** (también se ejecuta en cada push a `main`).
3. Al terminar, descarga la APK desde **Artifacts → mi-musica-apk**.

Esa APK va firmada con la clave de depuración y es solo para teléfonos de 64 bits (arm64): sirve para instalar en tus teléfonos, no para Play Store.

### Opción C · En tu PC (necesitas Android Studio + JDK 17)

```bash
pnpm install
pnpm prebuild                       # genera la carpeta android/
cd android && ./gradlew assembleRelease
# APK en android/app/build/outputs/apk/release/app-release.apk
```

## Antes de publicar en Play Store

- `android.package` en `app.config.ts` (hoy `com.juanmateuz.nexomusic`) no se puede cambiar después.
- Sube `android.versionCode` en cada versión nueva.
- Necesitas política de privacidad (la app lee archivos de audio y video del teléfono).
- El permiso de video (READ_MEDIA_VIDEO) exige justificarlo en la consola: es un reproductor de video.

## Instalar encima de la versión anterior

La versión anterior la firmó Manus con otro ID de paquete. Esta se instala como **app nueva**
(no la reemplaza). Desinstala la vieja cuando confirmes que esta funciona.
