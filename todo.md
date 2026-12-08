
## Corrección de parpadeo del video

- [x] Separar el `VideoView` de las filas virtualizadas de `FlatList`.
- [x] Mantener el panel de video estable encima de la lista.
- [x] Dejar que `FlatList` virtualice únicamente canciones y videos como filas normales.
- [x] Verificar scroll repetido arriba/abajo sin cambios de posición del video.
- [x] Ejecutar pruebas, TypeScript y lint.

## Limpieza y correcciones (dic 2026)

- [x] Eliminado `.project-config.json` (tenía credenciales de base de datos y API key en texto plano).
- [x] Eliminado el backend de plantilla sin uso (Express, tRPC, MySQL/Drizzle, OAuth de Manus) y 20+ dependencias.
- [x] Ecualizador falso eliminado (solo cambiaba un texto) y "Vista compacta" (no hacía nada).
- [x] Temporizador de apagado: ahora usa hora límite, se apaga solo tras dispararse y no se repite en cada arranque.
- [x] Escaneo del teléfono paginado (antes solo 200 archivos; ahora hasta 10.000).
- [x] Carpetas: solo entran archivos de audio/video (antes fotos/PDF aparecían como "audio") e IDs estables por ruta.
- [x] Importados: se copian a la carpeta privada de la app (antes quedaban en caché y Android podía borrarlos).
- [x] El reproductor ya no descarga un MP3 de internet al abrir la app.
- [x] Pistas de demostración solo en la vista web; en el teléfono la biblioteca arranca vacía con instrucciones.
- [x] Controles en pantalla de bloqueo / notificación multimedia (mantiene la música en segundo plano en Android).
- [x] Permisos: bloqueados micrófono, fotos, selección parcial y superposición; quitado POST_NOTIFICATIONS.
- [x] ID del paquete propio (`com.juanmateuz.nexomusic`), versión 1.1.0 (versionCode 2), esquema `nexomusic`.
- [x] `eas.json` (APK/AAB) y workflow de GitHub Actions para compilar la APK.
