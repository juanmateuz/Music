import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";

import { isUnwantedMedia, MEDIA_EXT } from "./media-filter";

export type MediaKind = "audio" | "video";

export type MediaItem = {
  id: string;
  title: string;
  artist: string;
  folder: string;
  kind: MediaKind;
  duration: number;
  uri: string;
  accent: string;
  origin?: "demo" | "device" | "folder" | "import";
};

export type ManualFolder = { name: string; uri: string };
export type FolderRule = { audio: boolean; video: boolean };
export type Playlist = { id: string; name: string; itemIds: string[] };

const AUDIO_FALLBACK = "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3";
const VIDEO_FALLBACK = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";

const DEMO_ITEMS: MediaItem[] = [
  { id: "aurora", title: "Aurora Lines", artist: "Sesiones demo", folder: "Música", kind: "audio", duration: 214, uri: AUDIO_FALLBACK, accent: "#C8F560" },
  { id: "midnight", title: "Midnight Drive", artist: "Luna Park", folder: "Descargas", kind: "audio", duration: 188, uri: AUDIO_FALLBACK, accent: "#7DD3FC" },
  { id: "city-lights", title: "City Lights", artist: "Sesiones demo", folder: "Música", kind: "audio", duration: 246, uri: AUDIO_FALLBACK, accent: "#FDA4AF" },
  { id: "summer-cut", title: "Summer Cut", artist: "Archivo local", folder: "Videos", kind: "video", duration: 97, uri: VIDEO_FALLBACK, accent: "#FDBA74" },
  { id: "whatsapp-voice", title: "Nota de voz · 12:42", artist: "WhatsApp", folder: "WhatsApp Audio", kind: "audio", duration: 48, uri: AUDIO_FALLBACK, accent: "#94A3B8" },
  { id: "whatsapp-video", title: "Video reenviado", artist: "WhatsApp", folder: "WhatsApp Video", kind: "video", duration: 61, uri: VIDEO_FALLBACK, accent: "#94A3B8" },
];

// Las pistas de demostración solo existen en la vista previa web. En el teléfono la
// biblioteca arranca vacía y se llena al escanear, elegir carpeta o importar.
const IS_WEB = Platform.OS === "web";
const DEMO_IDS = new Set(DEMO_ITEMS.map((item) => item.id));
const SEED_ITEMS: MediaItem[] = IS_WEB ? DEMO_ITEMS : [];

export { isUnwantedMedia };
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
const SCAN_PAGE_SIZE = 500;
const SCAN_MAX_ITEMS = 10000;

const STORAGE_KEYS = {
  excluded: "nexo-music/excluded-folders",
  favorites: "nexo-music/favorites",
  history: "nexo-music/history",
  carMode: "nexo-music/car-mode",
  manualFolders: "nexo-music/manual-folders",
  sleepTimerEndsAt: "nexo-music/sleep-timer-ends-at",
  folderRules: "nexo-music/folder-rules",
  hiddenItems: "nexo-music/hidden-items",
  playlists: "nexo-music/playlists",
  libraryOrder: "nexo-music/library-order",
  items: "nexo-music/library-items",
  lastScan: "nexo-music/last-scan",
};

export const DEFAULT_EXCLUDED_FOLDERS = ["WhatsApp Audio", "WhatsApp Video"];

export function canDeleteMediaFromDevice(item: MediaItem) {
  const origin = item.origin ?? (item.id.startsWith("device-") ? "device" : item.id.startsWith("folder-") ? "folder" : item.id.startsWith("import-") ? "import" : "demo");
  return Platform.OS !== "web" && (origin === "device" || origin === "folder");
}

function getFolderName(asset: any) {
  return asset?.albumId ? String(asset.albumId).replace(/^.*:/, "") : "Biblioteca del dispositivo";
}

function getFolderLabelFromUri(uri: string) {
  try {
    const decoded = decodeURIComponent(uri);
    const parts = decoded.split(/[\\/:]/).filter(Boolean);
    return parts[parts.length - 1] || "Carpeta seleccionada";
  } catch {
    return "Carpeta seleccionada";
  }
}

function getFileTitle(asset: any) {
  return String(asset?.filename || asset?.name || "Archivo sin nombre").replace(/\.[^/.]+$/, "");
}

function getKind(asset: any, name: string): MediaKind {
  const mime = String(asset?.mediaType || asset?.mimeType || "").toLowerCase();
  return mime.includes("video") || VIDEO_EXT.test(name) ? "video" : "audio";
}

export function formatClock(timestamp: number) {
  const date = new Date(timestamp);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function formatDuration(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

export function useMusicLibrary() {
  const [items, setItems] = useState<MediaItem[]>(SEED_ITEMS);
  const [excludedFolders, setExcludedFolders] = useState<string[]>(DEFAULT_EXCLUDED_FOLDERS);
  const [favorites, setFavorites] = useState<string[]>(IS_WEB ? ["aurora"] : []);
  const [history, setHistory] = useState<string[]>(IS_WEB ? ["midnight", "aurora"] : []);
  const [carMode, setCarMode] = useState(false);
  const [manualFolders, setManualFolders] = useState<ManualFolder[]>([]);
  // Hora (ms) a la que se detiene la reproducción; null = temporizador apagado.
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [folderRules, setFolderRules] = useState<Record<string, FolderRule>>({
    "WhatsApp Audio": { audio: false, video: true },
    "WhatsApp Video": { audio: true, video: false },
  });
  const [hiddenItems, setHiddenItems] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [libraryOrder, setLibraryOrder] = useState<string[]>([]);
  const [currentPlayingId, setCurrentPlayingIdState] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [lastScan, setLastScan] = useState(IS_WEB ? "Biblioteca de demostración" : "Toca Escanear para cargar tu música y videos");

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.excluded),
      AsyncStorage.getItem(STORAGE_KEYS.favorites),
      AsyncStorage.getItem(STORAGE_KEYS.history),
      AsyncStorage.getItem(STORAGE_KEYS.carMode),
      AsyncStorage.getItem(STORAGE_KEYS.manualFolders),
      AsyncStorage.getItem(STORAGE_KEYS.sleepTimerEndsAt),
      AsyncStorage.getItem(STORAGE_KEYS.folderRules),
      AsyncStorage.getItem(STORAGE_KEYS.hiddenItems),
      AsyncStorage.getItem(STORAGE_KEYS.playlists),
      AsyncStorage.getItem(STORAGE_KEYS.libraryOrder),
      AsyncStorage.getItem(STORAGE_KEYS.items),
      AsyncStorage.getItem(STORAGE_KEYS.lastScan),
    ]).then(([excluded, storedFavorites, storedHistory, storedCarMode, storedManualFolders, storedSleepTimerEndsAt, storedFolderRules, storedHiddenItems, storedPlaylists, storedLibraryOrder, storedItems, storedLastScan]) => {
      if (excluded) setExcludedFolders(JSON.parse(excluded));
      if (storedFavorites) setFavorites(JSON.parse(storedFavorites));
      if (storedHistory) setHistory(JSON.parse(storedHistory));
      if (storedCarMode) setCarMode(storedCarMode === "true");
      if (storedManualFolders) setManualFolders(JSON.parse(storedManualFolders));
      const endsAt = Number(storedSleepTimerEndsAt);
      if (endsAt > Date.now()) setSleepTimerEndsAt(endsAt);
      if (storedFolderRules) setFolderRules(JSON.parse(storedFolderRules));
      if (storedHiddenItems) setHiddenItems(JSON.parse(storedHiddenItems));
      if (storedPlaylists) setPlaylists(JSON.parse(storedPlaylists));
      if (storedLibraryOrder) setLibraryOrder(JSON.parse(storedLibraryOrder));
      if (storedItems) {
        const parsed: MediaItem[] = JSON.parse(storedItems);
        // Limpia las pistas de demostración que guardaban las versiones anteriores.
        // Limpia también lo que versiones anteriores escanearon de más (código .ts, tonos…).
        setItems(IS_WEB ? parsed : parsed.filter((item) => (item.origin ? item.origin !== "demo" : !DEMO_IDS.has(item.id)) && !(item.origin === "device" && isUnwantedMedia(item))));
      }
      if (storedLastScan) setLastScan(storedLastScan);
    }).catch(() => undefined);
  }, []);

  const persist = useCallback((key: string, value: unknown) => {
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => undefined);
  }, []);

  const persistItems = useCallback((next: MediaItem[]) => {
    persist(STORAGE_KEYS.items, next);
    return next;
  }, [persist]);

  const visibleItems = useMemo(() => items.filter((item) => {
    if (hiddenItems.includes(item.id) || excludedFolders.includes(item.folder)) return false;
    const rule = folderRules[item.folder];
    return !rule || rule[item.kind];
  }), [items, excludedFolders, folderRules, hiddenItems]);

  const orderedItems = useMemo(() => {
    const byId = new Map(items.map((item) => [item.id, item]));
    const seen = new Set<string>();
    return [...libraryOrder, ...items.map((item) => item.id)]
      .filter((id) => {
        if (seen.has(id) || !byId.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((id) => byId.get(id))
      .filter(Boolean) as MediaItem[];
  }, [items, libraryOrder]);

  const orderedVisibleItems = useMemo(() => {
    const visibleIds = new Set(visibleItems.map((item) => item.id));
    return orderedItems.filter((item) => visibleIds.has(item.id));
  }, [orderedItems, visibleItems]);

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((item) => counts.set(item.folder, (counts.get(item.folder) ?? 0) + 1));
    const detected = Array.from(counts.entries()).map(([name, count]) => ({ name, count, excluded: excludedFolders.includes(name), manual: false, rule: folderRules[name] ?? { audio: true, video: true } }));
    const detectedNames = new Set(detected.map((folder) => folder.name));
    const manual = manualFolders.filter((folder) => !detectedNames.has(folder.name)).map((folder) => ({ name: folder.name, count: 0, excluded: false, manual: true, rule: folderRules[folder.name] ?? { audio: true, video: true } }));
    return [...detected, ...manual];
  }, [items, excludedFolders, manualFolders, folderRules]);

  const toggleFolder = useCallback((folder: string) => {
    setExcludedFolders((current) => {
      const next = current.includes(folder) ? current.filter((name) => name !== folder) : [...current, folder];
      persist(STORAGE_KEYS.excluded, next);
      if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      return next;
    });
  }, [persist]);

  const setFolderRule = useCallback((folder: string, kind: MediaKind, enabled: boolean) => {
    setFolderRules((current) => {
      const next = { ...current, [folder]: { ...(current[folder] ?? { audio: true, video: true }), [kind]: enabled } };
      persist(STORAGE_KEYS.folderRules, next);
      return next;
    });
  }, [persist]);

  const toggleItemVisibility = useCallback((id: string) => {
    setHiddenItems((current) => {
      const next = current.includes(id) ? current.filter((itemId) => itemId !== id) : [...current, id];
      persist(STORAGE_KEYS.hiddenItems, next);
      return next;
    });
  }, [persist]);

  const forgetMediaItem = useCallback((id: string) => {
    setItems((current) => persistItems(current.filter((item) => item.id !== id)));
    setFavorites((current) => {
      const next = current.filter((itemId) => itemId !== id);
      persist(STORAGE_KEYS.favorites, next);
      return next;
    });
    setHistory((current) => {
      const next = current.filter((itemId) => itemId !== id);
      persist(STORAGE_KEYS.history, next);
      return next;
    });
    setHiddenItems((current) => {
      const next = current.filter((itemId) => itemId !== id);
      persist(STORAGE_KEYS.hiddenItems, next);
      return next;
    });
    setPlaylists((current) => {
      const next = current.map((playlist) => ({ ...playlist, itemIds: playlist.itemIds.filter((itemId) => itemId !== id) }));
      persist(STORAGE_KEYS.playlists, next);
      return next;
    });
  }, [persist, persistItems]);

  const deleteMediaFromDevice = useCallback(async (item: MediaItem) => {
    if (!canDeleteMediaFromDevice(item)) return "unsupported" as const;
    try {
      const origin = item.origin ?? (item.id.startsWith("device-") ? "device" : "folder");
      if (origin === "device") {
        const MediaLibrary = await import("expo-media-library");
        const deleted = await MediaLibrary.deleteAssetsAsync(item.id.replace(/^device-/, ""));
        if (!deleted) return "cancelled" as const;
      } else {
        const FileSystem = await import("expo-file-system");
        const file = new FileSystem.File(item.uri);
        file.delete();
      }
      forgetMediaItem(item.id);
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      return "deleted" as const;
    } catch {
      return "failed" as const;
    }
  }, [forgetMediaItem]);

  const createPlaylist = useCallback((name: string) => {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const playlist = { id: `playlist-${Date.now()}`, name: cleanName, itemIds: [] };
    setPlaylists((current) => {
      const next = [playlist, ...current];
      persist(STORAGE_KEYS.playlists, next);
      return next;
    });
    return playlist.id;
  }, [persist]);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((current) => {
      const next = current.filter((playlist) => playlist.id !== id);
      persist(STORAGE_KEYS.playlists, next);
      return next;
    });
  }, [persist]);

  const togglePlaylistItem = useCallback((playlistId: string, itemId: string) => {
    setPlaylists((current) => {
      const next = current.map((playlist) => playlist.id !== playlistId ? playlist : { ...playlist, itemIds: playlist.itemIds.includes(itemId) ? playlist.itemIds.filter((id) => id !== itemId) : [...playlist.itemIds, itemId] });
      persist(STORAGE_KEYS.playlists, next);
      return next;
    });
  }, [persist]);

  const movePlaylistItem = useCallback((playlistId: string, itemId: string, direction: -1 | 1) => {
    setPlaylists((current) => {
      const next = current.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        const index = playlist.itemIds.indexOf(itemId);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= playlist.itemIds.length) return playlist;
        const itemIds = [...playlist.itemIds];
        [itemIds[index], itemIds[target]] = [itemIds[target], itemIds[index]];
        return { ...playlist, itemIds };
      });
      persist(STORAGE_KEYS.playlists, next);
      return next;
    });
  }, [persist]);

  const moveLibraryItem = useCallback((itemId: string, targetId: string) => {
    setLibraryOrder((current) => {
      const ids = [...current, ...items.map((item) => item.id)].filter((id, index, all) => all.indexOf(id) === index && items.some((item) => item.id === id));
      const from = ids.indexOf(itemId);
      const target = ids.indexOf(targetId);
      if (from < 0 || target < 0 || from === target) return current;
      [ids[from], ids[target]] = [ids[target], ids[from]];
      persist(STORAGE_KEYS.libraryOrder, ids);
      return ids;
    });
  }, [items, persist]);

  const moveFavoriteItem = useCallback((itemId: string, direction: -1 | 1) => {
    setFavorites((current) => {
      const index = current.indexOf(itemId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      persist(STORAGE_KEYS.favorites, next);
      return next;
    });
  }, [persist]);

  const pickFolder = useCallback(async () => {
    if (Platform.OS === "web") {
      setLastScan("El selector de carpetas está disponible en Android");
      return false;
    }
    try {
      const FileSystem = await import("expo-file-system");
      const directory = await FileSystem.Directory.pickDirectoryAsync();
      const folder = { name: getFolderLabelFromUri(directory.uri), uri: directory.uri };
      setManualFolders((current) => {
        const next = [folder, ...current.filter((item) => item.uri !== folder.uri)];
        persist(STORAGE_KEYS.manualFolders, next);
        return next;
      });
      const entries = directory.list();
      const folderItems: MediaItem[] = entries
        .filter((entry: any) => typeof entry.list !== "function")
        .map((entry: any) => {
          const name = getFolderLabelFromUri(String(entry.uri));
          return { entry, name };
        })
        // Antes cualquier archivo (fotos, PDF…) entraba como "audio". Ahora solo audio/video.
        .filter(({ name }) => MEDIA_EXT.test(name))
        .map(({ entry, name }) => {
          const kind = getKind({ mimeType: "" }, name);
          // ID estable basado en la ruta del archivo: si la carpeta cambia, los favoritos y
          // playlists siguen apuntando al archivo correcto (antes dependía del orden).
          return { id: `folder-${encodeURIComponent(String(entry.uri))}`, title: name.replace(/\.[^/.]+$/, ""), artist: "Carpeta seleccionada", folder: folder.name, kind, duration: 0, uri: String(entry.uri), accent: kind === "video" ? "#FDBA74" : "#7DD3FC", origin: "folder" as const };
        });
      const folderPrefix = encodeURIComponent(directory.uri);
      setItems((current) => persistItems([...folderItems, ...current.filter((item) => !(item.origin === "folder" && item.folder === folder.name) && !item.id.startsWith(`folder-${folderPrefix}`))]));
      setFolderRules((current) => {
        const next = { ...current, [folder.name]: current[folder.name] ?? { audio: true, video: true } };
        persist(STORAGE_KEYS.folderRules, next);
        return next;
      });
      const message = `${folderItems.length} archivos de ${folder.name}`;
      setLastScan(message);
      persist(STORAGE_KEYS.lastScan, message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      return true;
    } catch {
      setLastScan("Selección de carpeta cancelada");
      return false;
    }
  }, [persist, persistItems]);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((itemId) => itemId !== id) : [id, ...current];
      persist(STORAGE_KEYS.favorites, next);
      return next;
    });
  }, [persist]);

  const markPlayed = useCallback((id: string) => {
    setHistory((current) => {
      const next = [id, ...current.filter((itemId) => itemId !== id)].slice(0, 20);
      persist(STORAGE_KEYS.history, next);
      return next;
    });
  }, [persist]);

  const setCurrentPlayingId = useCallback((id: string | null) => {
    setCurrentPlayingIdState(id);
  }, []);

  const toggleCarMode = useCallback(() => {
    setCarMode((current) => {
      const next = !current;
      persist(STORAGE_KEYS.carMode, next);
      return next;
    });
  }, [persist]);

  const setSleepTimer = useCallback((minutes: number) => {
    const endsAt = minutes > 0 ? Date.now() + minutes * 60 * 1000 : null;
    setSleepTimerEndsAt(endsAt);
    persist(STORAGE_KEYS.sleepTimerEndsAt, endsAt ?? 0);
  }, [persist]);

  const scanDevice = useCallback(async () => {
    setIsScanning(true);
    try {
      if (Platform.OS === "web") {
        setLastScan("Vista previa · usa la app Android para escanear");
        return;
      }
      const MediaLibrary = await import("expo-media-library");
      const permission = await MediaLibrary.requestPermissionsAsync(false, ["audio", "video"]);
      if (!permission.granted) {
        setLastScan("Permiso de biblioteca pendiente");
        return;
      }
      const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
      const albumNames = new Map(albums.map((album: any) => [String(album.id), String(album.title)]));
      // Recorre todas las páginas (antes solo leía los primeros 200 archivos).
      const assets: any[] = [];
      let after: string | undefined;
      for (;;) {
        const page = await MediaLibrary.getAssetsAsync({ first: SCAN_PAGE_SIZE, after, mediaType: ["audio", "video"], sortBy: ["modificationTime"] });
        assets.push(...page.assets);
        setLastScan(`Escaneando… ${assets.length} archivos`);
        if (!page.hasNextPage || assets.length >= SCAN_MAX_ITEMS) break;
        after = page.endCursor;
      }
      const usefulAssets = assets.filter((asset: any) => !isUnwantedMedia({ uri: String(asset.uri || ""), kind: getKind(asset, String(asset.filename || "")), duration: Number(asset.duration || 0) }, String(asset.filename || "")));
      const deviceItems: MediaItem[] = usefulAssets.map((asset: any) => {
        const filename = String(asset.filename || "");
        const kind = getKind(asset, filename);
        return {
          id: `device-${asset.id}`,
          title: getFileTitle(asset),
          artist: "Biblioteca local",
          folder: albumNames.get(String(asset.albumId)) ?? getFolderName(asset),
          kind,
          duration: Number(asset.duration || 0),
          uri: asset.uri,
          accent: kind === "video" ? "#FDBA74" : "#7DD3FC",
          origin: "device",
        };
      });
      setItems((current) => persistItems([...deviceItems, ...current.filter((item) => !item.id.startsWith("device-"))]));
      const message = assets.length >= SCAN_MAX_ITEMS ? `${deviceItems.length} archivos encontrados (límite de ${SCAN_MAX_ITEMS})` : `${deviceItems.length} archivos encontrados`;
      setLastScan(message);
      persist(STORAGE_KEYS.lastScan, message);
    } catch {
      setLastScan("No se pudo acceder a la biblioteca");
    } finally {
      setIsScanning(false);
    }
  }, [persist, persistItems]);

  const importFiles = useCallback(async () => {
    try {
      const DocumentPicker = await import("expo-document-picker");
      const result = await DocumentPicker.getDocumentAsync({ type: ["audio/*", "video/*"], multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return 0;
      // El selector deja los archivos en caché y Android puede borrarla. Se copian a la
      // carpeta privada de la app para que sigan disponibles.
      let importDir: any = null;
      if (Platform.OS !== "web") {
        try {
          const FileSystem = await import("expo-file-system");
          importDir = new FileSystem.Directory(FileSystem.Paths.document, "imports");
          importDir.create({ intermediates: true, idempotent: true });
          const stamp = Date.now();
          for (const [index, asset] of result.assets.entries()) {
            const source = new FileSystem.File(asset.uri);
            const target = new FileSystem.File(importDir, `${stamp}-${index}-${String(asset.name || "archivo").replace(/[^\w.\- ]+/g, "_")}`);
            source.copy(target);
            (asset as any).persistentUri = target.uri;
          }
        } catch {
          importDir = null;
        }
      }
      const imported: MediaItem[] = result.assets.map((asset: any, index: number) => {
        const name = String(asset.name || `Importado ${index + 1}`);
        const kind = getKind(asset, name);
        return { id: `import-${Date.now()}-${index}`, title: name.replace(/\.[^/.]+$/, ""), artist: "Importado", folder: "Importados", kind, duration: 0, uri: asset.persistentUri ?? asset.uri, accent: kind === "video" ? "#FDBA74" : "#C8F560", origin: "import" as const };
      });
      setItems((current) => persistItems([...imported, ...current]));
      const message = `${imported.length} archivo${imported.length === 1 ? "" : "s"} importado${imported.length === 1 ? "" : "s"}`;
      setLastScan(message);
      persist(STORAGE_KEYS.lastScan, message);
      return imported.length;
    } catch {
      setLastScan("No se pudo importar el archivo");
      return 0;
    }
  }, [persist, persistItems]);

  return { items, visibleItems: orderedVisibleItems, folders, excludedFolders, favorites, history, currentPlayingId, carMode, manualFolders, folderRules, sleepTimerEndsAt, hiddenItems, playlists, libraryOrder, isScanning, lastScan, toggleFolder, setFolderRule, toggleItemVisibility, forgetMediaItem, deleteMediaFromDevice, createPlaylist, deletePlaylist, togglePlaylistItem, movePlaylistItem, moveLibraryItem, moveFavoriteItem, pickFolder, toggleFavorite, markPlayed, setCurrentPlayingId, toggleCarMode, setSleepTimer, scanDevice, importFiles };
}

export type MusicLibrary = ReturnType<typeof useMusicLibrary>;
const MusicContext = createContext<MusicLibrary | null>(null);

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const library = useMusicLibrary();
  return <MusicContext.Provider value={library}>{children}</MusicContext.Provider>;
}

export function useMusic() {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusic debe usarse dentro de MusicProvider");
  return context;
}

export { AUDIO_FALLBACK, VIDEO_FALLBACK };
