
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

## v1.2 (dic 2026)

- [x] Nombre visible "Mi Música" e ícono nuevo (play + ondas, azul oscuro y cian). El ID interno sigue igual para no perder datos.
- [x] Escaneo: se descartan archivos de código `.ts` (Android los toma como video), tonos, notificaciones, alarmas, grabaciones, notas de voz, carpetas `Android/` y ocultas, y audios de menos de 30 s. También se limpian de bibliotecas ya guardadas.
- [x] Video: un solo reproductor que cambia de fuente; al terminar en ventana pequeña o PiP pasa al siguiente sin quedar en negro y conserva el tamaño.

## v1.3 (dic 2026)

- [x] Lista: filas de altura fija + getItemLayout; ya no salta al desplazarse rápido.
- [x] Deslizar para borrar: solo con gesto claramente horizontal hacia la izquierda (antes se activaba al hacer scroll).
- [x] Video: sigue sonando con la pantalla apagada / en segundo plano, con controles en la notificación.
- [x] Audio: botones de adelantar/retroceder 10 s en la pantalla de bloqueo.

## v1.4 (dic 2026)

- [x] Botones de video anterior / siguiente junto a pausa (también en la ventana pequeña).
- [x] Las flechas de la barra inferior ahora también cambian de video y saltan entre audios aunque haya videos en la cola.

## v1.5 (dic 2026)

- [x] Personaje animado en la barra inferior (muñeco bailando o cara que cambia de color; tocar para alternar). Ritmo simulado por canción, sin permiso de micrófono; funciona con música y video y descansa en pausa.
- [x] La barra muestra "Reproduciendo video" / "Video en pausa".

## v1.6 (dic 2026)

- [x] Ecualizador circular de colores (estilo audio spectrum) como animación por defecto de la barra inferior; tocar alterna ecualizador → muñeco → cara.

## v1.7 (dic 2026)

- [x] Solo queda el ecualizador circular (sin muñeco ni cara), en azul y verde.
- [x] Tocarlo lo apaga/enciende (se recuerda).

## v1.8 (dic 2026)

- [x] Ecualizador: cada barra sube y baja con objetivos aleatorios a intervalos aleatorios (sube rápido, cae lento); ya no se repite el patrón.

## v1.9 (dic 2026)

- [x] Ecualizador más tranquilo: cambios cada 150–320 ms, subida y caída más suaves, giro más lento.

## v2.0 (dic 2026)

- [x] "Continuar": tarjetas con lo que quedó a medias (progreso y tiempo restante). Mantener presionado para quitar.
- [x] Visto/escuchada ✓ automático al terminar; mantener presionada una fila para marcar/desmarcar. Barra de progreso en cada fila.
- [x] Orden natural de números (2 antes que 10) en Nombre, Duración y Recientes.
- [x] Reproductor a pantalla completa para música (toca la barra inferior): ecualizador grande, barra de tiempo, aleatorio/repetir, favorito y escuchada.
- [x] Progreso guardado en una sola memoria (migra el formato anterior).
