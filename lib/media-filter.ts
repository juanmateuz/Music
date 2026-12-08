/** Reglas para descartar archivos que no son música ni videos del usuario. Sin dependencias de React Native para poder probarlas. */
// Solo extensiones de música y video reales. Ojo: ".ts" NO está a propósito: Android lo
// clasifica como video (MPEG-TS), pero casi siempre son archivos de código TypeScript.
export const MEDIA_EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|wma|mp4|m4v|mov|webm|mkv|avi|3gp)$/i;
// Carpetas del sistema y de otras apps: tonos, notificaciones, alarmas, grabaciones,
// notas de voz, caché de apps (Android/data, Android/media), carpetas ocultas, etc.
const SYSTEM_PATH = /\/(android\/(data|media|obb)|notifications?|ringtones?|alarms?|recordings?|call ?recordings?|voice ?recorder|sounds?\/recordings|whatsapp ?voice ?notes|telegram ?audio|\.[^/]+)\//i;
// Audios más cortos que esto suelen ser tonos, notificaciones o notas de voz.
const MIN_AUDIO_SECONDS = 30;
const MIN_VIDEO_SECONDS = 2;

/** true si el archivo es de sistema / código / demasiado corto y no debe aparecer. */
export function isUnwantedMedia(item: { uri: string; title?: string; kind: "audio" | "video"; duration: number }, filename = "") {
  let path = "";
  try {
    path = decodeURIComponent(String(item.uri || ""));
  } catch {
    path = String(item.uri || "");
  }
  const name = filename || path.split("/").pop() || "";
  if (name && !MEDIA_EXT.test(name)) return true;
  if (SYSTEM_PATH.test(path)) return true;
  if (item.duration > 0 && item.kind === "audio" && item.duration < MIN_AUDIO_SECONDS) return true;
  if (item.duration > 0 && item.kind === "video" && item.duration < MIN_VIDEO_SECONDS) return true;
  return false;
}
