import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/**
 * Memoria de reproducción guardada en el teléfono:
 * - progress: dónde quedó cada video/canción (segundos), su duración y cuándo se vio.
 * - watched: lo que ya se terminó (✓ visto).
 *
 * Se guarda en una sola clave y se avisa a la pantalla como máximo cada pocos segundos
 * mientras se reproduce, para no redibujar la lista a cada instante.
 */

export type ProgressEntry = { position: number; duration: number; updatedAt: number };
type Memory = { progress: Record<string, ProgressEntry>; watched: Record<string, number> };

const STORAGE_KEY = "nexo-music/playback-memory";
const LEGACY_PROGRESS_PREFIX = "nexo-music/video-progress/";
const NOTIFY_THROTTLE_MS = 5000;
const MIN_POSITION = 5;
const END_MARGIN = 3;

let memory: Memory = { progress: {}, watched: {} };
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
let lastNotify = 0;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  lastNotify = Date.now();
  if (notifyTimer) {
    clearTimeout(notifyTimer);
    notifyTimer = null;
  }
  listeners.forEach((listener) => listener());
}

function notify(immediate: boolean) {
  if (immediate || Date.now() - lastNotify >= NOTIFY_THROTTLE_MS) {
    emit();
    return;
  }
  if (!notifyTimer) notifyTimer = setTimeout(emit, NOTIFY_THROTTLE_MS - (Date.now() - lastNotify));
}

function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(memory)).catch(() => undefined);
  }, 1500);
}

function update(next: Memory, immediate: boolean) {
  memory = next;
  persist();
  notify(immediate);
}

export function loadPlaybackMemory() {
  if (loaded) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        memory = { progress: parsed.progress ?? {}, watched: parsed.watched ?? {} };
      }
      // Migra el progreso guardado por versiones anteriores (una clave por video).
      const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(LEGACY_PROGRESS_PREFIX));
      if (keys.length) {
        const pairs = await AsyncStorage.multiGet(keys);
        const progress = { ...memory.progress };
        for (const [key, value] of pairs) {
          const id = key.slice(LEGACY_PROGRESS_PREFIX.length);
          const position = Number(value);
          if (!progress[id] && Number.isFinite(position) && position >= MIN_POSITION) progress[id] = { position, duration: 0, updatedAt: 0 };
        }
        memory = { ...memory, progress };
        await AsyncStorage.multiRemove(keys);
        persist();
      }
    } catch {
      // Si falla la lectura, se empieza vacío.
    }
    loaded = true;
    emit();
  })();
  return loading;
}

export function getProgress(id: string): ProgressEntry | undefined {
  return memory.progress[id];
}

/** Guarda la posición. Si está a menos de 3 s del final, cuenta como terminado. */
export function saveProgress(id: string, position: number, duration: number) {
  if (!id || !Number.isFinite(position)) return;
  if (duration > 0 && position >= duration - END_MARGIN) {
    markWatched(id, true);
    return;
  }
  if (position < MIN_POSITION) return;
  const previous = memory.progress[id];
  if (previous && Math.abs(previous.position - position) < 1 && previous.duration === duration) return;
  update({ ...memory, progress: { ...memory.progress, [id]: { position: Math.floor(position), duration: duration > 0 ? duration : previous?.duration ?? 0, updatedAt: Date.now() } } }, false);
}

export function clearProgress(id: string) {
  if (!memory.progress[id]) return;
  const progress = { ...memory.progress };
  delete progress[id];
  update({ ...memory, progress }, true);
}

export function markWatched(id: string, watched: boolean) {
  if (watched && memory.watched[id] && !memory.progress[id]) return;
  if (!watched && !memory.watched[id]) return;
  const progress = { ...memory.progress };
  delete progress[id];
  const watchedMap = { ...memory.watched };
  if (watched) watchedMap[id] = Date.now();
  else delete watchedMap[id];
  update({ progress, watched: watchedMap }, true);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  loadPlaybackMemory();
  return () => listeners.delete(listener);
}

function snapshot() {
  return memory;
}

/** Memoria de reproducción para componentes (se actualiza sola). */
export function usePlaybackMemory() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
