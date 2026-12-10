import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";
import { useEvent, useEventListener } from "expo";
import * as ScreenOrientation from "expo-screen-orientation";
import Slider from "@react-native-community/slider";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  FlatList,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { RhythmBuddy } from "@/components/rhythm-buddy";
import { naturalCompare } from "@/lib/natural-sort";
import { clearProgress, getProgress, loadPlaybackMemory, markWatched, saveProgress, usePlaybackMemory } from "@/lib/playback-memory";
import { PlayingIndicator } from "@/components/playing-indicator";
import { useColors } from "@/hooks/use-colors";
import { useAccentTheme } from "@/lib/accent-theme";
import { canDeleteMediaFromDevice, formatClock, formatDuration, type MediaItem, useMusic } from "@/lib/music-library";
import { clampDeleteSwipe, DELETE_REVEAL_WIDTH, getDeleteSwipeTarget } from "@/lib/swipe-delete";
import { clampVideoTime, getDoubleTapSeekDelta, getMiniVideoCorner, normalizeVideoSpeed, VIDEO_SPEEDS, type MiniVideoCorner, type TapSide, type VideoSpeed } from "@/lib/video-controls";

type Filter = "todos" | "audio" | "video";
type SortMode = "manual" | "recent" | "name" | "duration";
type RepeatMode = "off" | "all" | "one";
type LibraryView = "all" | "folders";
const PLAYER_STORAGE_KEY = "nexo-music/player-state";
const VIDEO_SPEED_STORAGE_KEY = "nexo-music/video-speed";

function FolderIcon({ excluded }: { excluded: boolean }) {
  const { palette } = useAccentTheme();
  return (
    <View style={[styles.folderIcon, excluded ? styles.folderIconMuted : { backgroundColor: palette.primary }]}>
      <IconSymbol name={excluded ? "eye.slash" : "folder.fill"} size={19} color={excluded ? "#64748B" : "#10141B"} />
    </View>
  );
}

const TRACK_ROW_HEIGHT = 70;
const TRACK_ROW_HEIGHT_CAR = 86;
const TRACK_ROW_GAP = 7;
const LIST_PADDING_TOP = 18;

const InlineVideo = memo(function InlineVideo({ videoId, source, title, subtitle, sticky = false, onClose, onEnded, onPrevious, onNext, onPlayingChange }: { videoId: string; source: string; title: string; subtitle: string; sticky?: boolean; onClose: () => void; onEnded: () => void; onPrevious: () => void; onNext: () => void; onPlayingChange?: (playing: boolean) => void }) {
  const { palette } = useAccentTheme();
  const [controlsVisible, setControlsVisible] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<VideoSpeed>(1);
  const [seekFeedback, setSeekFeedback] = useState<"back" | "forward" | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [miniCorner, setMiniCorner] = useState<MiniVideoCorner>("right");
  const [resumePosition, setResumePosition] = useState<number | null>(null);
  const [resumeLoaded, setResumeLoaded] = useState(false);
  const [resumeNotice, setResumeNotice] = useState("");
  const videoRef = useRef<VideoView>(null);
  const lastTapRef = useRef<{ side: TapSide; time: number } | null>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingProgressRef = useRef<number | null>(null);
  const latestPositionRef = useRef(0);
  const resumeAppliedRef = useRef(false);
  const retryCountRef = useRef(0);
  const finishHandledRef = useRef(false);
  const miniDragX = useRef(new Animated.Value(0)).current;
  const miniDragResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => minimized && Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35,
    onPanResponderMove: (_, gesture) => miniDragX.setValue(gesture.dx),
    onPanResponderRelease: (_, gesture) => {
      setMiniCorner((current) => getMiniVideoCorner(gesture.dx, current));
      Animated.timing(miniDragX, { toValue: 0, duration: 140, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => Animated.timing(miniDragX, { toValue: 0, duration: 140, useNativeDriver: true }).start(),
    onPanResponderTerminationRequest: () => true,
  }), [miniDragX, minimized]);
  // Un solo reproductor para todos los videos: al pasar al siguiente se cambia la fuente
  // (player.replace) en vez de destruir y crear otro. Antes, al terminar un video en la
  // ventana pequeña / PiP, el reproductor se destruía y la ventana quedaba en negro.
  // La fuente lleva título para la notificación multimedia / pantalla de bloqueo.
  const titleRef = useRef({ title, subtitle });
  titleRef.current = { title, subtitle };
  const buildSource = useCallback((uri: string) => ({ uri, metadata: { title: titleRef.current.title, artist: titleRef.current.subtitle } }), []);
  const initialSourceRef = useRef({ uri: source, metadata: { title, artist: subtitle } });
  const loadedVideoIdRef = useRef(videoId);
  const sourceRef = useRef(source);
  const [loadedSource, setLoadedSource] = useState<string | null>(source);
  const player = useVideoPlayer(initialSourceRef.current, (instance) => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.5;
    instance.muted = false;
    instance.volume = 1;
    instance.audioMixingMode = "doNotMix";
    // Sigue sonando con la pantalla apagada o la app en segundo plano (útil para cursos,
    // conferencias o música en video) y muestra controles en la notificación.
    instance.staysActiveInBackground = true;
    instance.showNowPlayingNotification = true;
    instance.playbackRate = 1;
    instance.preservesPitch = true;
    instance.play();
  });
  const handleFinished = useCallback(() => {
    if (finishHandledRef.current) return;
    finishHandledRef.current = true;
    markWatched(loadedVideoIdRef.current, true);
    onEnded();
  }, [onEnded]);
  useEventListener(player, "playToEnd", handleFinished);
  useEventListener(player, "sourceLoad", () => setLoadedSource(sourceRef.current));
  const timeUpdate = useEvent(player, "timeUpdate", { currentTime: player.currentTime, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);
  useEffect(() => () => onPlayingChange?.(false), [onPlayingChange]);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { muted } = useEvent(player, "mutedChange", { muted: player.muted });
  const hasAudioTrack = player.audioTrack !== null;
  const currentTime = timeUpdate?.currentTime ?? player.currentTime;
  // Mientras carga el video nuevo, duración 0: así no se usa el tiempo del video anterior
  // para guardar progreso, reanudar o detectar el final.
  const sourceReady = loadedSource === source;
  const duration = sourceReady && status === "readyToPlay" && Number.isFinite(player.duration) ? player.duration : 0;
  const safeCurrentTime = Math.max(0, Math.min(currentTime, duration || currentTime));

  useEffect(() => {
    if (duration <= 0 || status !== "readyToPlay") return;
    if (safeCurrentTime >= duration - 0.15) {
      handleFinished();
    } else if (safeCurrentTime < duration - 0.5) {
      finishHandledRef.current = false;
    }
  }, [duration, handleFinished, safeCurrentTime, status]);

  useEffect(() => {
    latestPositionRef.current = safeCurrentTime;
  }, [safeCurrentTime]);

  const durationRef = useRef(0);
  useEffect(() => {
    if (duration > 0) durationRef.current = duration;
  }, [duration]);

  const saveVideoPosition = useCallback((position: number) => {
    if (!Number.isFinite(position) || position < 2) return;
    // Guarda progreso (para "Continuar viendo"); cerca del final lo marca como visto.
    saveProgress(loadedVideoIdRef.current, position, durationRef.current);
  }, []);

  // Cambio de video sin desmontar: guarda el progreso del anterior y carga el siguiente
  // en el mismo reproductor (se mantiene la ventana pequeña, el PiP y la velocidad).
  useEffect(() => {
    sourceRef.current = source;
    if (loadedVideoIdRef.current === videoId) return;
    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    pendingProgressRef.current = null;
    saveVideoPosition(latestPositionRef.current);
    loadedVideoIdRef.current = videoId;
    durationRef.current = 0;
    latestPositionRef.current = 0;
    finishHandledRef.current = false;
    retryCountRef.current = 0;
    setLoadedSource(null);
    player.replace(buildSource(source));
    player.play();
    // Respaldo por si el evento de carga no llega: si ya está listo, se da por cargado.
    const fallback = setTimeout(() => {
      if (player.status === "readyToPlay") setLoadedSource(source);
    }, 4000);
    return () => clearTimeout(fallback);
  }, [buildSource, player, saveVideoPosition, source, videoId]);

  const scheduleSavePosition = useCallback((position: number) => {
    if (!Number.isFinite(position) || position < 2) return;
    pendingProgressRef.current = position;
    if (progressTimerRef.current) return;
    progressTimerRef.current = setTimeout(() => {
      progressTimerRef.current = null;
      const pending = pendingProgressRef.current;
      pendingProgressRef.current = null;
      if (pending !== null) saveVideoPosition(pending);
    }, 1000);
  }, [saveVideoPosition]);

  useEffect(() => {
    if (status === "readyToPlay" && duration > 0 && loadedVideoIdRef.current === videoId) scheduleSavePosition(safeCurrentTime);
  }, [duration, safeCurrentTime, scheduleSavePosition, status, videoId]);

  useEffect(() => {
    resumeAppliedRef.current = false;
    setResumeLoaded(false);
    setResumePosition(null);
    setResumeNotice("");
    let cancelled = false;
    loadPlaybackMemory().then(() => {
      const entry = getProgress(videoId);
      if (!cancelled && entry && entry.position >= 2) setResumePosition(entry.position);
    }).catch(() => undefined).finally(() => {
      if (!cancelled) setResumeLoaded(true);
    });
    return () => { cancelled = true; };
  }, [videoId]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setControlsVisible(false), 4500);
  }, []);

  const toggleMinimized = useCallback(() => {
    if (minimized) {
      setMinimized(false);
      showControls();
      return;
    }
    setMinimized(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    setControlsVisible(false);
  }, [minimized, showControls]);

  const retryVideo = useCallback(() => {
    retryCountRef.current = 0;
    player.replace(buildSource(source));
    player.play();
    showControls();
  }, [buildSource, player, showControls, source]);

  useEffect(() => {
    if (status === "readyToPlay") {
      retryCountRef.current = 0;
      return;
    }
    if (status !== "error" && status !== "loading" && status !== "idle") return;
    const retryTimer = setInterval(() => {
      if (retryCountRef.current >= 3) return;
      retryCountRef.current += 1;
      player.replace(buildSource(source));
      player.play();
    }, status === "error" ? 350 : 8000);
    return () => clearInterval(retryTimer);
  }, [buildSource, player, source, status]);

  useEffect(() => {
    if (!resumeLoaded || resumeAppliedRef.current || status !== "readyToPlay" || duration <= 0) return;
    resumeAppliedRef.current = true;
    if (resumePosition === null) return;
    if (resumePosition >= duration - 3) {
      clearProgress(videoId);
      return;
    }
    const position = Math.max(0, Math.min(resumePosition, duration - 1));
    player.currentTime = position;
    player.play();
    setResumeNotice(`Reanudando en ${formatDuration(position)}`);
    if (resumeNoticeTimerRef.current) clearTimeout(resumeNoticeTimerRef.current);
    resumeNoticeTimerRef.current = setTimeout(() => setResumeNotice(""), 2400);
  }, [duration, player, resumeLoaded, resumePosition, status, videoId]);

  useEffect(() => () => {
    if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    if (resumeNoticeTimerRef.current) clearTimeout(resumeNoticeTimerRef.current);
    pendingProgressRef.current = null;
    saveVideoPosition(latestPositionRef.current);
  }, [saveVideoPosition]);

  useEffect(() => {
    AsyncStorage.getItem(VIDEO_SPEED_STORAGE_KEY).then((stored) => {
      const value = normalizeVideoSpeed(stored);
      setPlaybackRate(value);
      player.playbackRate = value;
    }).catch(() => undefined);
    return () => {
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (Platform.OS !== "web") ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    };
  }, [player]);

  const seekBy = useCallback((seconds: number) => {
    const nextTime = clampVideoTime(safeCurrentTime, seconds, duration);
    player.currentTime = nextTime;
    setSeekFeedback(seconds < 0 ? "back" : "forward");
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setSeekFeedback(null), 650);
    showControls();
  }, [duration, player, safeCurrentTime, showControls]);

  const handleVideoTap = (side: TapSide) => {
    const now = Date.now();
    const previous = lastTapRef.current;
    const seekDelta = getDoubleTapSeekDelta(previous, side, now);
    if (seekDelta !== null) {
      lastTapRef.current = null;
      seekBy(seekDelta);
      return;
    }
    lastTapRef.current = { side, time: now };
    showControls();
  };

  const changeSpeed = (speed: VideoSpeed) => {
    setPlaybackRate(speed);
    player.playbackRate = speed;
    player.preservesPitch = true;
    AsyncStorage.setItem(VIDEO_SPEED_STORAGE_KEY, String(speed)).catch(() => undefined);
    showControls();
  };

  const enterFullscreen = async () => {
    showControls();
    try {
      if (Platform.OS !== "web") {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      }
      await videoRef.current?.enterFullscreen();
    } catch {
      if (Platform.OS !== "web") {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
      }
    }
  };

  return (
    <Animated.View
      {...miniDragResponder.panHandlers}
      style={[
        styles.videoFrame,
        sticky && styles.videoFrameSticky,
        minimized && styles.videoFrameMini,
        minimized && (miniCorner === "left" ? styles.videoFrameMiniLeft : styles.videoFrameMiniRight),
        minimized && { transform: [{ translateX: miniDragX }] },
      ]}
    >
      <View style={[styles.videoSurface, sticky && styles.videoSurfaceSticky, minimized && styles.videoSurfaceMini]}>
        <VideoView
          style={styles.video}
          ref={videoRef}
          player={player}
          nativeControls={false}
          pointerEvents={minimized ? "none" : "auto"}
          contentFit="contain"
          fullscreenOptions={{ enable: true, orientation: "landscape", autoExitOnRotate: false }}
          onFullscreenExit={() => {
            if (Platform.OS !== "web") {
              ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
            }
            showControls();
          }}
          allowsPictureInPicture
          startsPictureInPictureAutomatically={isPlaying}
        />
        {status !== "readyToPlay" && status !== "error" && (
          <View style={styles.videoLoadingOverlay} pointerEvents="none">
            <ActivityIndicator size="small" color={palette.primary} />
            <Text style={styles.videoLoadingText}>Cargando video…</Text>
          </View>
        )}
        {status === "error" && (
          <View style={styles.videoErrorOverlay}>
            <Text style={styles.videoErrorText}>No se pudo cargar este video</Text>
            <Pressable accessibilityLabel="Reintentar cargar video" onPress={retryVideo} style={styles.videoRetryButton}>
              <Text style={styles.videoRetryText}>Reintentar</Text>
            </Pressable>
          </View>
        )}
        {resumeNotice ? <View style={styles.videoResumeNotice} pointerEvents="none"><Text style={styles.videoResumeText}>{resumeNotice}</Text></View> : null}
        <Pressable
          accessibilityLabel="Tocar dos veces para retroceder 10 segundos"
          onPress={() => handleVideoTap("left")}
          pointerEvents={minimized ? "none" : "auto"}
          style={[styles.videoTapZone, styles.videoTapZoneLeft]}
        />
        <Pressable
          accessibilityLabel="Tocar dos veces para adelantar 10 segundos"
          onPress={() => handleVideoTap("right")}
          pointerEvents={minimized ? "none" : "auto"}
          style={[styles.videoTapZone, styles.videoTapZoneRight]}
        />
        {!minimized && <View style={styles.videoBadge}>
          <IconSymbol name="video.fill" size={14} color={palette.primary} />
          <Text style={[styles.videoBadgeText, { color: palette.primary }]}>VIDEO LOCAL</Text>
        </View>}
        <View style={styles.videoWindowActions} pointerEvents="box-none">
          <Pressable
            accessibilityLabel={minimized ? "Restaurar video" : "Minimizar video"}
            onPress={toggleMinimized}
            style={styles.videoWindowButton}
          >
            <Text style={styles.videoWindowGlyph}>{minimized ? "□" : "—"}</Text>
          </Pressable>
          {!minimized && <Pressable accessibilityLabel="Pantalla completa" onPress={enterFullscreen} style={styles.videoWindowButton}><IconSymbol name="arrow.up.left.and.arrow.down.right" size={16} color="#EAF0F2" /></Pressable>}
          <Pressable
            accessibilityLabel="Cerrar video"
            onPress={() => {
              player.pause();
              onClose();
            }}
            style={styles.videoWindowButton}
          >
            <IconSymbol name="xmark" size={16} color="#EAF0F2" />
          </Pressable>
        </View>
        {controlsVisible && (
          <View style={styles.videoOverlayControls} pointerEvents="box-none">
            <View style={[styles.videoOverlayRow, minimized && styles.videoOverlayRowMini]} pointerEvents="box-none">
              <Pressable
                accessibilityLabel="Video anterior"
                hitSlop={8}
                onPress={() => { showControls(); onPrevious(); }}
                style={({ pressed }) => [styles.videoOverlaySkip, minimized && styles.videoOverlaySkipMini, pressed && styles.pressed]}
              >
                <IconSymbol name="backward.end.fill" size={minimized ? 18 : 24} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityLabel={isPlaying ? "Pausar video" : "Reproducir video"}
                onPress={() => isPlaying ? player.pause() : player.play()}
                style={[styles.videoOverlayPlay, minimized && styles.videoOverlayPlayMini, { backgroundColor: palette.primary }]}
              >
                <IconSymbol name={isPlaying ? "pause.fill" : "play.fill"} size={minimized ? 17 : 21} color="#10141B" />
              </Pressable>
              <Pressable
                accessibilityLabel="Video siguiente"
                hitSlop={8}
                onPress={() => { showControls(); onNext(); }}
                style={({ pressed }) => [styles.videoOverlaySkip, minimized && styles.videoOverlaySkipMini, pressed && styles.pressed]}
              >
                <IconSymbol name="forward.end.fill" size={minimized ? 18 : 24} color="#FFFFFF" />
              </Pressable>
            </View>
            {seekFeedback && (
              <View style={[styles.videoSeekFeedback, seekFeedback === "back" ? styles.videoSeekFeedbackLeft : styles.videoSeekFeedbackRight]}>
                <Text style={[styles.videoSeekFeedbackText, { color: palette.primary }]}>{seekFeedback === "back" ? "−10" : "+10"}</Text>
              </View>
            )}
          </View>
        )}
      </View>
      {controlsVisible && !minimized && <View style={styles.videoControls}>
        <View style={styles.videoProgressLine}>
          <Text style={styles.videoProgressTime}>{formatDuration(safeCurrentTime)}</Text>
          <Slider
            style={styles.videoSlider}
            minimumValue={0}
            maximumValue={Math.max(duration, 1)}
            value={duration > 0 ? Math.min(safeCurrentTime, duration) : 0}
            disabled={duration <= 0}
            minimumTrackTintColor={palette.primary}
            maximumTrackTintColor="#526074"
            thumbTintColor={palette.primary}
            onSlidingComplete={(value) => { if (duration > 0) player.currentTime = value; }}
          />
          <Text style={styles.videoProgressTime}>{duration > 0 ? formatDuration(duration) : "--:--"}</Text>
        </View>
        <View style={styles.videoSingleControlRow}>
          <Pressable onPress={() => seekBy(-10)} style={styles.videoSkipButton}><Text style={[styles.videoSkipText, { color: palette.primary }]}>−10</Text></Pressable>
          <Pressable onPress={() => seekBy(10)} style={styles.videoSkipButton}><Text style={[styles.videoSkipText, { color: palette.primary }]}>+10</Text></Pressable>
          <Pressable onPress={() => { player.muted = !player.muted; }} style={[styles.videoSoundButton, !muted && [styles.videoSoundButtonActive, { backgroundColor: palette.primary }]]}><IconSymbol name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={16} color={muted ? "#A9B5C4" : "#10141B"} /></Pressable>
          <Text style={styles.videoSpeedLabelInline}>Velocidad</Text>
          {VIDEO_SPEEDS.map((speed) => (
            <Pressable key={speed} onPress={() => changeSpeed(speed)} style={[styles.videoSpeedPill, playbackRate === speed && [styles.videoSpeedPillActive, { backgroundColor: palette.primary }]]}>
              <Text style={[styles.videoSpeedText, playbackRate === speed && styles.videoSpeedTextActive]}>{speed}×</Text>
            </Pressable>
          ))}
        </View>
        {(!hasAudioTrack || muted) && <Text style={styles.videoAudioStatus}>{muted && hasAudioTrack ? "Audio silenciado" : "Sin pista de audio"}</Text>}
      </View>}
      {minimized && <View style={styles.videoMiniHint}><Text style={styles.videoMiniHintText}>Arrastra para mover</Text></View>}
    </Animated.View>
  );
}, (previous, next) => previous.source === next.source && previous.sticky === next.sticky);

const TrackRow = memo(function TrackRow({
  item,
  active,
  playing,
  favorite,
  carMode,
  onPress,
  onFavorite,
  onQueue,
  onHide,
  onDelete,
  orderIndex,
  orderCount,
  watched = false,
  progress = 0,
  onToggleWatched,
  onMove,
}: {
  item: MediaItem;
  active: boolean;
  playing: boolean;
  favorite: boolean;
  carMode: boolean;
  onPress: () => void;
  onFavorite: () => void;
  onQueue: () => void;
  onHide: () => void;
  onDelete: () => void;
  orderIndex?: number;
  orderCount?: number;
  onMove?: (direction: -1 | 1) => void;
  watched?: boolean;
  progress?: number;
  onToggleWatched?: () => void;
}) {
  const { palette } = useAccentTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const swipeOpen = useRef(false);
  const [deleteRevealed, setDeleteRevealed] = useState(false);
  const animateSwipe = useCallback((target: number) => {
    swipeOpen.current = target < 0;
    setDeleteRevealed(target < 0);
    Animated.timing(translateX, { toValue: target, duration: 150, useNativeDriver: true }).start();
  }, [translateX]);
  const swipeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    // Solo un gesto claramente horizontal (y hacia la izquierda para abrir) activa el borrado.
    // Antes bastaba un desplazamiento diagonal y, al hacer scroll, una fila se ponía roja.
    onMoveShouldSetPanResponder: (_, gesture) => {
      const horizontal = Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2.5;
      return horizontal && (swipeOpen.current || gesture.dx < 0);
    },
    onPanResponderTerminationRequest: () => true,
    onShouldBlockNativeResponder: () => false,
    onPanResponderGrant: () => setDeleteRevealed(true),
    onPanResponderMove: (_, gesture) => translateX.setValue(clampDeleteSwipe(gesture.dx, swipeOpen.current ? -DELETE_REVEAL_WIDTH : 0)),
    onPanResponderRelease: (_, gesture) => animateSwipe(getDeleteSwipeTarget(gesture.dx, swipeOpen.current ? -DELETE_REVEAL_WIDTH : 0)),
    onPanResponderTerminate: () => animateSwipe(swipeOpen.current ? -DELETE_REVEAL_WIDTH : 0),
  }), [animateSwipe, translateX]);

  return (
    <View style={styles.swipeRow}>
      <Pressable
        accessibilityLabel={`Eliminar ${item.title}`}
        accessibilityElementsHidden={!deleteRevealed}
        importantForAccessibility={deleteRevealed ? "auto" : "no-hide-descendants"}
        pointerEvents={deleteRevealed ? "auto" : "none"}
        disabled={!deleteRevealed}
        onPress={() => {
          animateSwipe(0);
          onDelete();
        }}
        style={({ pressed }) => [styles.deleteReveal, pressed && styles.deleteRevealPressed]}
      >
        <IconSymbol name="trash.fill" size={18} color="#FFFFFF" />
        <Text style={styles.deleteRevealText}>Eliminar</Text>
      </Pressable>
      <Animated.View {...swipeResponder.panHandlers} style={{ transform: [{ translateX }] }}>
        <Pressable
          accessibilityHint="Mantén presionado para marcar como visto. Desliza a la izquierda para eliminar"
          onPress={() => {
            if (swipeOpen.current) animateSwipe(0);
            else onPress();
          }}
          onLongPress={onToggleWatched}
          delayLongPress={450}
          style={({ pressed }) => [styles.trackRow, carMode && styles.trackRowCar, active && styles.trackRowActive, pressed && styles.pressed]}
        >
          <View style={[styles.trackArtwork, carMode && styles.trackArtworkCar, { backgroundColor: item.accent }]}> 
            {playing ? <PlayingIndicator color={palette.contrast} /> : <IconSymbol name={item.kind === "video" ? "video.fill" : "music.note"} size={20} color="#10141B" />}
            {watched ? <View style={styles.watchedBadge}><IconSymbol name="checkmark" size={10} color="#05070D" /></View> : null}
          </View>
          <View style={styles.trackMeta}>
            <Text style={[styles.trackTitle, carMode && styles.trackTitleCar, playing && { color: palette.primary }]} numberOfLines={1}>{item.title}</Text>
            <Text style={styles.trackArtist} numberOfLines={1}>{watched ? "Visto · " : ""}{item.artist} · {item.folder}</Text>
          </View>
          <Text style={[styles.trackDuration, carMode && styles.trackDurationCar]}>{formatDuration(item.duration)}</Text>
          {onMove && orderIndex !== undefined && orderCount !== undefined ? <View style={styles.libraryOrderControls}><Pressable disabled={orderIndex === 0} onPress={() => onMove(-1)} hitSlop={5} style={({ pressed }) => [styles.libraryOrderButton, orderIndex === 0 && styles.disabled, pressed && styles.pressed]}><Text style={styles.libraryOrderButtonText}>↑</Text></Pressable><Pressable disabled={orderIndex === orderCount - 1} onPress={() => onMove(1)} hitSlop={5} style={({ pressed }) => [styles.libraryOrderButton, orderIndex === orderCount - 1 && styles.disabled, pressed && styles.pressed]}><Text style={styles.libraryOrderButtonText}>↓</Text></Pressable></View> : null}
          <Pressable onPress={onQueue} hitSlop={10} style={({ pressed }) => [styles.iconButton, carMode && styles.iconButtonCar, pressed && styles.pressed]} accessibilityLabel={`Añadir ${item.title} a la cola`}>
            <IconSymbol name="list.bullet" size={carMode ? 20 : 17} color={palette.primary} />
          </Pressable>
          <Pressable onPress={onFavorite} hitSlop={10} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <IconSymbol name={favorite ? "heart.fill" : "heart"} size={19} color={favorite ? "#FB7185" : "#8490A3"} />
          </Pressable>
          <Pressable onPress={onHide} hitSlop={10} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} accessibilityLabel={`Ocultar ${item.title}`}>
            <IconSymbol name="eye.slash" size={17} color="#8490A3" />
          </Pressable>
          {progress > 0 && !watched ? <View pointerEvents="none" style={styles.rowProgressTrack}><View style={[styles.rowProgressFill, { width: `${Math.round(Math.min(progress, 1) * 100)}%`, backgroundColor: palette.primary }]} /></View> : null}
        </Pressable>
      </Animated.View>
    </View>
  );
}, (previous, next) => previous.item === next.item && previous.active === next.active && previous.playing === next.playing && previous.favorite === next.favorite && previous.carMode === next.carMode && previous.orderIndex === next.orderIndex && previous.orderCount === next.orderCount && previous.watched === next.watched && Math.round((previous.progress ?? 0) * 50) === Math.round((next.progress ?? 0) * 50));

function NowPlayingSheet({
  visible, onClose, item, playing, position, duration, onSeek, onToggle, onPrevious, onNext,
  shuffle, onShuffle, repeatMode, onRepeat, favorite, onFavorite, watched, onToggleWatched, queueCount, onOpenQueue, statusText,
}: {
  visible: boolean; onClose: () => void; item: MediaItem; playing: boolean; position: number; duration: number;
  onSeek: (value: number) => void; onToggle: () => void; onPrevious: () => void; onNext: () => void;
  shuffle: boolean; onShuffle: () => void; repeatMode: RepeatMode; onRepeat: () => void;
  favorite: boolean; onFavorite: () => void; watched: boolean; onToggleWatched: () => void;
  queueCount: number; onOpenQueue: () => void; statusText: string;
}) {
  const { palette } = useAccentTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const ringSize = Math.min(300, width - 90);
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? position;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.npScreen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 18 }]}>
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <RadialGradient id="npBlue" cx="15%" cy="8%" r="75%">
              <Stop offset="0" stopColor="#2F7BFF" stopOpacity="0.32" />
              <Stop offset="1" stopColor="#2F7BFF" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="npGreen" cx="90%" cy="95%" r="70%">
              <Stop offset="0" stopColor="#22E08A" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#22E08A" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#npBlue)" />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#npGreen)" />
        </Svg>
        <View style={styles.npTopBar}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Cerrar" style={({ pressed }) => [styles.npRoundButton, pressed && styles.pressed]}>
            <IconSymbol name="chevron.down" size={26} color="#E6EDF5" />
          </Pressable>
          <View style={styles.npTopCopy}>
            <Text style={styles.npEyebrow}>REPRODUCIENDO</Text>
            <Text style={styles.npFolder} numberOfLines={1}>{item.folder}</Text>
          </View>
          <Pressable onPress={onOpenQueue} hitSlop={12} accessibilityLabel="Abrir cola" style={({ pressed }) => [styles.npRoundButton, pressed && styles.pressed]}>
            <IconSymbol name="list.bullet" size={20} color="#E6EDF5" />
            <Text style={styles.npQueueCount}>{queueCount}</Text>
          </Pressable>
        </View>

        <View style={styles.npRingWrap}>
          <RhythmBuddy active={playing} seed={item.id} size={ringSize} bare />
        </View>

        <View style={styles.npInfoRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.npTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.npArtist} numberOfLines={1}>{item.artist}</Text>
          </View>
          <Pressable onPress={onFavorite} hitSlop={10} accessibilityLabel={favorite ? "Quitar de favoritos" : "Añadir a favoritos"} style={({ pressed }) => [styles.npIconButton, pressed && styles.pressed]}>
            <IconSymbol name={favorite ? "heart.fill" : "heart"} size={26} color={favorite ? "#FB7185" : "#9AA7B8"} />
          </Pressable>
        </View>

        <Slider
          style={styles.npSlider}
          minimumValue={0}
          maximumValue={Math.max(duration, 1)}
          value={Math.min(shown, Math.max(duration, 1))}
          minimumTrackTintColor={palette.primary}
          maximumTrackTintColor="#334155"
          thumbTintColor={palette.primary}
          onValueChange={setScrub}
          onSlidingComplete={(value) => { onSeek(value); setScrub(null); }}
        />
        <View style={styles.npTimes}>
          <Text style={styles.npTime}>{formatDuration(shown)}</Text>
          <Text style={styles.npTime}>-{formatDuration(Math.max(0, duration - shown))}</Text>
        </View>

        <View style={styles.npControls}>
          <Pressable onPress={onShuffle} hitSlop={10} accessibilityLabel="Aleatorio" style={({ pressed }) => [styles.npSideButton, pressed && styles.pressed]}>
            <IconSymbol name="shuffle" size={22} color={shuffle ? palette.primary : "#7C8899"} />
          </Pressable>
          <Pressable onPress={onPrevious} hitSlop={10} accessibilityLabel="Anterior" style={({ pressed }) => [styles.npSkipButton, pressed && styles.pressed]}>
            <IconSymbol name="backward.end.fill" size={34} color="#F2F5F7" />
          </Pressable>
          <Pressable onPress={onToggle} accessibilityLabel={playing ? "Pausar" : "Reproducir"} style={({ pressed }) => [styles.npPlayButton, { backgroundColor: palette.primary }, pressed && styles.pressed]}>
            <IconSymbol name={playing ? "pause.fill" : "play.fill"} size={34} color="#0B1220" />
          </Pressable>
          <Pressable onPress={onNext} hitSlop={10} accessibilityLabel="Siguiente" style={({ pressed }) => [styles.npSkipButton, pressed && styles.pressed]}>
            <IconSymbol name="forward.end.fill" size={34} color="#F2F5F7" />
          </Pressable>
          <Pressable onPress={onRepeat} hitSlop={10} accessibilityLabel="Repetir" style={({ pressed }) => [styles.npSideButton, pressed && styles.pressed]}>
            <IconSymbol name={repeatMode === "one" ? "repeat.1" : "repeat"} size={22} color={repeatMode !== "off" ? palette.primary : "#7C8899"} />
          </Pressable>
        </View>

        <View style={styles.npFooter}>
          <Pressable onPress={onToggleWatched} style={({ pressed }) => [styles.npChip, watched && { borderColor: palette.primary }, pressed && styles.pressed]}>
            <IconSymbol name={watched ? "checkmark.circle.fill" : "checkmark.circle"} size={17} color={watched ? palette.primary : "#9AA7B8"} />
            <Text style={[styles.npChipText, watched && { color: palette.primary }]}>{watched ? "Escuchada" : "Marcar escuchada"}</Text>
          </Pressable>
          {statusText ? <Text style={styles.npStatus}>{statusText}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

function QueueRow({ item, index, active, onMove, onRemove }: { item: MediaItem; index: number; active: boolean; onMove: (index: number, direction: -1 | 1) => void; onRemove: (id: string) => void }) {
  const { palette } = useAccentTheme();
  const translateY = useRef(new Animated.Value(0)).current;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
    onPanResponderMove: (_, gesture) => translateY.setValue(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      if (Math.abs(gesture.dy) > 28) onMove(index, gesture.dy > 0 ? 1 : -1);
    },
  }), [index, onMove, translateY]);
  return <Animated.View style={[styles.queueRow, active && [styles.queueRowActive, { backgroundColor: palette.deep, borderColor: palette.primary }], { transform: [{ translateY }] }]}><View style={[styles.queueArtwork, { backgroundColor: item.accent }]}><IconSymbol name={item.kind === "video" ? "video.fill" : "music.note"} size={15} color="#10141B" /></View><View style={styles.queueCopy}><Text style={styles.queueItemTitle} numberOfLines={1}>{item.title}</Text><Text style={styles.queueItemMeta}>{item.folder}</Text></View><View {...responder.panHandlers} style={styles.dragHandle}><Text style={[styles.dragHandleText, { color: palette.primary }]}>☰</Text></View><Pressable onPress={() => onRemove(item.id)}><Text style={styles.queueRemove}>×</Text></Pressable></Animated.View>;
}

export default function HomeScreen() {
  const colors = useColors();
  const { palette, setCoverAccent } = useAccentTheme();
  const { play, queue, shuffle: shuffleParam } = useLocalSearchParams<{ play?: string | string[]; queue?: string | string[]; shuffle?: string | string[] }>();
  const {
    visibleItems,
    folders,
    history,
    favorites,
    currentPlayingId,
    setCurrentPlayingId,
    carMode,
    isScanning,
    lastScan,
    toggleFavorite,
    markPlayed,
    toggleCarMode,
    sleepTimerEndsAt,
    setSleepTimer,
    scanDevice,
    importFiles,
    toggleItemVisibility,
    deleteMediaFromDevice,
    moveLibraryItem,
  } = useMusic();
  const [filter, setFilter] = useState<Filter>("todos");
  const [libraryView, setLibraryView] = useState<LibraryView>("all");
  const [selectedId, setSelectedId] = useState("aurora");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [folderPending, startFolderTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [showQueue, setShowQueue] = useState(false);
  const [playerStateReady, setPlayerStateReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [closedVideoId, setClosedVideoId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<MediaItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  // Sin fuente inicial: antes descargaba un MP3 de internet al abrir la app.
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const requestedPlayId = Array.isArray(play) ? play[0] : play;
  const requestedQueueParam = Array.isArray(queue) ? queue[0] : queue;
  const requestedQueueIds = useMemo(() => requestedQueueParam?.split(",").filter(Boolean) ?? [], [requestedQueueParam]);
  const requestedShuffle = Array.isArray(shuffleParam) ? shuffleParam[0] : shuffleParam;

  useEffect(() => {
    AsyncStorage.getItem(PLAYER_STORAGE_KEY).then((stored) => {
      if (stored) {
        const saved = JSON.parse(stored);
        if (!requestedQueueIds.length && Array.isArray(saved.queueIds)) setQueueIds(saved.queueIds);
        if (!requestedShuffle && typeof saved.shuffle === "boolean") setShuffle(saved.shuffle);
        if (saved.repeatMode === "off" || saved.repeatMode === "all" || saved.repeatMode === "one") setRepeatMode(saved.repeatMode);
        if (!requestedPlayId && typeof saved.selectedId === "string") setSelectedId(saved.selectedId);
      }
      setPlayerStateReady(true);
    }).catch(() => setPlayerStateReady(true));
  }, [requestedPlayId, requestedQueueIds, requestedShuffle]);

  useEffect(() => {
    if (requestedQueueIds.length) setQueueIds(requestedQueueIds);
    if (requestedShuffle) setShuffle(requestedShuffle === "1" || requestedShuffle === "true");
  }, [requestedQueueIds, requestedShuffle]);

  useEffect(() => {
    if (!playerStateReady) return;
    AsyncStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify({ queueIds, shuffle, repeatMode, selectedId })).catch(() => undefined);
  }, [playerStateReady, queueIds, shuffle, repeatMode, selectedId]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => undefined);
  }, []);

  // Temporizador de apagado basado en hora límite (no en un setTimeout suelto):
  // - se apaga solo después de dispararse (antes quedaba activo y se repetía en cada arranque),
  // - se revisa al volver la app al frente y con cada actualización nativa del reproductor,
  //   porque Android puede congelar los timers de JavaScript con la pantalla apagada.
  const fireSleepTimer = useCallback(() => {
    player.pause();
    setCurrentPlayingId(null);
    setIsPlaying(false);
    setSleepTimer(0);
  }, [player, setCurrentPlayingId, setSleepTimer]);

  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const check = () => {
      if (Date.now() >= sleepTimerEndsAt) fireSleepTimer();
    };
    const timer = setTimeout(check, Math.max(0, sleepTimerEndsAt - Date.now()));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [fireSleepTimer, sleepTimerEndsAt]);

  useEffect(() => {
    if (sleepTimerEndsAt && status.playing && Date.now() >= sleepTimerEndsAt) fireSleepTimer();
  }, [fireSleepTimer, sleepTimerEndsAt, status.currentTime, status.playing]);

  // Controles en la pantalla de bloqueo / notificación multimedia. En Android esto también
  // arranca el servicio en primer plano que evita que el sistema corte la música en segundo plano.
  const lockScreenTrackRef = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS === "web" || !status.playing || !currentPlayingId) return;
    if (lockScreenTrackRef.current === currentPlayingId) return;
    const track = visibleItems.find((item) => item.id === currentPlayingId);
    if (!track || track.kind !== "audio") return;
    try {
      const metadata = { title: track.title, artist: track.artist, albumTitle: track.folder };
      if (lockScreenTrackRef.current) player.updateLockScreenMetadata(metadata);
      else player.setActiveForLockScreen(true, metadata, { showSeekForward: true, showSeekBackward: true });
      lockScreenTrackRef.current = track.id;
    } catch {
      // Si el dispositivo no lo soporta, la reproducción sigue igual.
    }
  }, [currentPlayingId, player, status.playing, visibleItems]);

  const selected = useMemo(
    () => visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0],
    [selectedId, visibleItems],
  );
  const visibleFolders = useMemo(() => folders.filter((folder) => !folder.excluded), [folders]);
  const deferredFilter = useDeferredValue(filter);
  const deferredFolder = useDeferredValue(selectedFolder);
  const deferredSearch = useDeferredValue(search);
  const deferredSortMode = useDeferredValue(sortMode);
  const videoPlayerVisible = Boolean(selected?.kind === "video" && selected.uri && closedVideoId !== selected.id && (libraryView === "all" || !deferredFolder || selected.folder === deferredFolder));

  const tracks = useMemo(() => visibleItems.filter((item) => {
    const matchesType = deferredFilter === "todos" || item.kind === deferredFilter;
    const matchesFolder = libraryView === "all" || !deferredFolder || item.folder === deferredFolder;
    const query = deferredSearch.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${item.title} ${item.artist} ${item.folder}`.toLocaleLowerCase().includes(query);
    return matchesType && matchesFolder && matchesSearch;
  }).sort((a, b) => {
    if (deferredSortMode === "manual") return 0;
    if (deferredSortMode === "name") return naturalCompare(a.title, b.title);
    if (deferredSortMode === "duration") return b.duration - a.duration || naturalCompare(a.title, b.title);
    // Recientes primero; el resto en orden natural (2 antes que 10).
    const recentA = history.indexOf(a.id);
    const recentB = history.indexOf(b.id);
    return (recentA < 0 ? 999 : recentA) - (recentB < 0 ? 999 : recentB) || naturalCompare(a.title, b.title);
  }), [deferredFilter, deferredFolder, deferredSearch, deferredSortMode, history, libraryView, visibleItems]);

  // Progreso guardado y "visto" (se actualiza solo, como máximo cada 5 s mientras suena).
  const playbackMemory = usePlaybackMemory();
  const continueItems = useMemo(() => {
    const byId = new Map(visibleItems.map((item) => [item.id, item]));
    return Object.entries(playbackMemory.progress)
      .filter(([id]) => byId.has(id) && !playbackMemory.watched[id])
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, 10)
      .map(([id, entry]) => {
        const item = byId.get(id)!;
        const duration = entry.duration || item.duration;
        return { item, position: entry.position, duration, ratio: duration > 0 ? entry.position / duration : 0 };
      });
  }, [playbackMemory, visibleItems]);
  const progressRatio = useCallback((item: MediaItem) => {
    const entry = playbackMemory.progress[item.id];
    if (!entry) return 0;
    const duration = entry.duration || item.duration;
    return duration > 0 ? entry.position / duration : 0;
  }, [playbackMemory]);
  const toggleWatched = useCallback((item: MediaItem) => {
    markWatched(item.id, !playbackMemory.watched[item.id]);
  }, [playbackMemory]);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);

  const [headerHeight, setHeaderHeight] = useState(0);
  const rowStride = (carMode ? TRACK_ROW_HEIGHT_CAR : TRACK_ROW_HEIGHT) + TRACK_ROW_GAP;
  const getTrackLayout = useCallback((_: ArrayLike<MediaItem> | null | undefined, index: number) => ({
    length: rowStride,
    offset: LIST_PADDING_TOP + headerHeight + rowStride * index,
    index,
  }), [headerHeight, rowStride]);

  useEffect(() => {
    if (selectedFolder && !visibleFolders.some((folder) => folder.name === selectedFolder)) {
      setSelectedFolder(null);
    }
  }, [selectedFolder, visibleFolders]);

  useEffect(() => {
    if (selectedId && !visibleItems.some((item) => item.id === selectedId)) {
      setSelectedId(visibleItems[0]?.id ?? "");
    }
  }, [selectedId, visibleItems]);

  useEffect(() => {
    if (!requestedPlayId) return;
    const requested = visibleItems.find((item) => item.id === requestedPlayId);
    if (!requested) return;
    setSelectedId(requested.id);
    markPlayed(requested.id);
    setCurrentPlayingId(requested.kind === "audio" ? requested.id : null);
    setCoverAccent(requested.accent);
    setClosedVideoId(null);
    if (requested.kind === "audio") {
      player.replace(requested.uri);
      player.seekTo(0);
      player.play();
      setIsPlaying(true);
    } else {
      player.pause();
      setIsPlaying(false);
    }
  }, [markPlayed, player, requestedPlayId, setCoverAccent, setCurrentPlayingId, visibleItems]);

  const chooseFolder = (folder: string) => {
    startFolderTransition(() => {
      setLibraryView("folders");
      setSelectedFolder((current) => current === folder ? null : folder);
    });
  };

  const chooseAllItems = () => {
    startFolderTransition(() => {
      setLibraryView("all");
      setSelectedFolder(null);
    });
  };

  const queueItems = useMemo(() => queueIds.map((id) => visibleItems.find((item) => item.id === id)).filter(Boolean) as MediaItem[], [queueIds, visibleItems]);
  const addToQueue = useCallback((id: string) => {
    setQueueIds((current) => [...current.filter((itemId) => itemId !== id), id]);
  }, []);
  const moveLibraryTrack = useCallback((id: string, direction: -1 | 1) => {
    const index = tracks.findIndex((item) => item.id === id);
    const target = tracks[index + direction];
    if (!target) return;
    moveLibraryItem(id, target.id);
  }, [moveLibraryItem, tracks]);
  // Avanza o retrocede entre videos. "automatic" = llamado al terminar un video (respeta
  // repetir); con los botones siempre se puede dar la vuelta a la lista.
  const stepVideo = useCallback((direction: -1 | 1, automatic: boolean) => {
    const queuedVideos = queueItems.filter((item) => item.kind === "video");
    const videos = queuedVideos.length ? queuedVideos : tracks.filter((item) => item.kind === "video");
    if (!videos.length || !selected) return;
    const currentIndex = videos.findIndex((item) => item.id === selected.id);
    let nextIndex = direction === 1 && shuffle && videos.length > 1
      ? Math.floor(Math.random() * (videos.length - 1))
      : currentIndex + direction;
    if (direction === 1 && shuffle && videos.length > 1 && nextIndex >= currentIndex) nextIndex += 1;
    if (nextIndex >= videos.length) {
      if (automatic && repeatMode !== "all") { setCoverAccent(null); return; }
      nextIndex = 0;
    }
    if (nextIndex < 0) nextIndex = videos.length - 1;
    const next = videos[nextIndex];
    if (!next) return;
    setSelectedId(next.id);
    setCurrentPlayingId(null);
    setCoverAccent(next.accent);
    setClosedVideoId(null);
    markPlayed(next.id);
  }, [markPlayed, queueItems, repeatMode, selected, setCoverAccent, setCurrentPlayingId, shuffle, tracks]);
  const playNextVideo = useCallback(() => stepVideo(1, true), [stepVideo]);
  const skipToNextVideo = useCallback(() => stepVideo(1, false), [stepVideo]);
  const skipToPreviousVideo = useCallback(() => stepVideo(-1, false), [stepVideo]);
  useEffect(() => {
    if (playerStateReady && !queueIds.length && tracks.length) setQueueIds(tracks.map((item) => item.id));
  }, [playerStateReady, queueIds.length, tracks]);

  useEffect(() => {
    if (playerStateReady && sortMode === "manual" && tracks.length) setQueueIds(tracks.map((item) => item.id));
  }, [playerStateReady, sortMode, tracks]);

  const playItem = (item: MediaItem) => {
    setSelectedId(item.id);
    if (item.kind === "video") setClosedVideoId(null);
    markPlayed(item.id);
    setCoverAccent(item.accent);
    if (item.kind === "audio") {
      setCurrentPlayingId(item.id);
      player.replace(item.uri);
      player.seekTo(0);
      player.play();
      setIsPlaying(true);
    } else {
      setCurrentPlayingId(null);
      player.pause();
      setIsPlaying(false);
    }
  };

  const togglePlayback = () => {
    if (!selected || selected.kind !== "audio") return;
    if (isPlaying || status.playing) {
      player.pause();
      setCurrentPlayingId(null);
      setCoverAccent(null);
      setIsPlaying(false);
    } else {
      player.play();
      setCurrentPlayingId(selected.id);
      setCoverAccent(selected.accent);
      setIsPlaying(true);
    }
  };

  const playNext = useCallback(() => {
    if (!selected || !queueItems.length) {
      setCurrentPlayingId(null);
      setCoverAccent(null);
      setIsPlaying(false);
      return;
    }
    if (repeatMode === "one") {
      player.replace(selected.uri);
      player.seekTo(0);
      player.play();
      setCurrentPlayingId(selected.id);
      setCoverAccent(selected.accent);
      setIsPlaying(true);
      return;
    }
    const audioQueue = queueItems.filter((item) => item.kind === "audio");
    if (!audioQueue.length) return;
    const currentIndex = audioQueue.findIndex((item) => item.id === selected.id);
    let nextIndex = shuffle ? Math.floor(Math.random() * audioQueue.length) : currentIndex + 1;
    if (nextIndex >= audioQueue.length) {
      if (repeatMode !== "all") { setCurrentPlayingId(null); setCoverAccent(null); setIsPlaying(false); return; }
      nextIndex = 0;
    }
    const next = audioQueue[nextIndex];
    if (!next || next.kind !== "audio") return;
    setSelectedId(next.id);
    setCurrentPlayingId(next.id);
    setCoverAccent(next.accent);
    markPlayed(next.id);
    player.replace(next.uri);
    player.seekTo(0);
    player.play();
    setIsPlaying(true);
  }, [markPlayed, player, queueItems, repeatMode, selected, setCoverAccent, setCurrentPlayingId, shuffle]);

  const cycleRepeat = () => setRepeatMode((current) => current === "off" ? "all" : current === "all" ? "one" : "off");

  const playRelative = (direction: -1 | 1) => {
    // Con un video seleccionado, las flechas de la barra inferior también cambian de video
    // (antes no hacían nada).
    if (selected?.kind === "video") {
      stepVideo(direction, false);
      return;
    }
    const audios = queueItems.filter((item) => item.kind === "audio");
    if (!audios.length) return;
    const currentIndex = audios.findIndex((item) => item.id === selected?.id);
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + direction + audios.length) % audios.length;
    const next = audios[nextIndex];
    if (!next) return;
    setSelectedId(next.id);
    setCurrentPlayingId(next.id);
    setCoverAccent(next.accent);
    markPlayed(next.id);
    player.replace(next.uri);
    player.seekTo(0);
    player.play();
    setIsPlaying(true);
  };

  useEffect(() => {
    if (!status.didJustFinish || !selected || selected.kind !== "audio") return;
    markWatched(selected.id, true);
    playNext();
  }, [playNext, selected, status.didJustFinish]);

  const removeFromQueue = (id: string) => setQueueIds((current) => current.filter((itemId) => itemId !== id));
  const prepareRemoval = (item: MediaItem) => {
    removeFromQueue(item.id);
    if (selectedId === item.id) {
      player.pause();
      setIsPlaying(false);
      setClosedVideoId(item.id);
      setSelectedId(visibleItems.find((entry) => entry.id !== item.id)?.id ?? "");
    }
  };
  const removeOnlyFromLibrary = () => {
    if (!deleteCandidate) return;
    prepareRemoval(deleteCandidate);
    toggleItemVisibility(deleteCandidate.id);
    setDeleteCandidate(null);
    setDeleteError("");
  };
  const deleteFromDevice = async () => {
    if (!deleteCandidate || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    const item = deleteCandidate;
    const wasSelected = selectedId === item.id;
    if (wasSelected) {
      player.pause();
      setIsPlaying(false);
      if (item.kind === "video") setClosedVideoId(item.id);
    }
    const result = await deleteMediaFromDevice(item);
    setIsDeleting(false);
    if (result === "deleted") {
      prepareRemoval(item);
      setDeleteCandidate(null);
    } else if (result === "cancelled") {
      if (wasSelected && item.kind === "video") setClosedVideoId(null);
      setDeleteCandidate(null);
    } else {
      if (wasSelected && item.kind === "video") setClosedVideoId(null);
      setDeleteError("No se pudo borrar el archivo. Revisa los permisos o quítalo solo de la biblioteca.");
    }
  };
  const moveInQueue = (id: string, direction: -1 | 1) => setQueueIds((current) => {
    const index = current.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.length) return current;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  return (
    <ScreenContainer className="px-5" containerClassName="bg-[#151B24]" style={{ backgroundColor: "#151B24" }}>
      {videoPlayerVisible && selected?.kind === "video" && (
        <View style={styles.videoDock}>
          <InlineVideo
            videoId={selected.id}
            source={selected.uri}
            title={selected.title}
            subtitle={selected.folder}
            sticky
            onEnded={playNextVideo}
            onPrevious={skipToPreviousVideo}
            onNext={skipToNextVideo}
            onPlayingChange={setVideoPlaying}
            onClose={() => { setClosedVideoId(selected.id); setCoverAccent(null); }}
          />
        </View>
      )}
      <FlatList
        data={tracks}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        style={styles.libraryList}
        // El VideoView vive fuera de FlatList para que Android no lo virtualice
        // ni recalcule la altura de las canciones al desplazarse.
        removeClippedSubviews={false}
        // Todas las filas miden lo mismo: con getItemLayout el FlatList no tiene que
        // adivinar alturas y la lista ya no "salta" al desplazarse rápido (bug del video).
        getItemLayout={getTrackLayout}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={11}
        updateCellsBatchingPeriod={30}
        contentContainerStyle={styles.content}
        renderItem={({ item, index }) => (
          <TrackRow
            item={item}
            active={selected?.id === item.id}
            playing={currentPlayingId === item.id && item.kind === "audio"}
            favorite={favorites.includes(item.id)}
            carMode={carMode}
            onPress={() => playItem(item)}
            onFavorite={() => toggleFavorite(item.id)}
            onQueue={() => addToQueue(item.id)}
            onHide={() => toggleItemVisibility(item.id)}
            onDelete={() => {
              setDeleteError("");
              setDeleteCandidate(item);
            }}
            orderIndex={sortMode === "manual" ? index : undefined}
            orderCount={sortMode === "manual" ? tracks.length : undefined}
            onMove={sortMode === "manual" ? (direction) => moveLibraryTrack(item.id, direction) : undefined}
            watched={Boolean(playbackMemory.watched[item.id])}
            progress={progressRatio(item)}
            onToggleWatched={() => toggleWatched(item)}
          />
        )}
        ListHeaderComponent={
          <View onLayout={(event) => { const height = event.nativeEvent.layout.height; if (Math.abs(height - headerHeight) > 0.5) setHeaderHeight(height); }}>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>MI MÚSICA</Text>
                <Text style={styles.title}>Tu música,<Text style={[styles.titleAccent, { color: palette.primary }]}> sin ruido.</Text></Text>
              </View>
              <Pressable onPress={() => router.push("/settings")} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                <IconSymbol name="gearshape.fill" size={21} color={colors.foreground} />
              </Pressable>
            </View>

            <View style={styles.heroCard}>
              <View style={styles.heroGlow} />
              <View style={styles.heroCopy}>
                <Text style={[styles.heroKicker, { color: palette.primary }]}>BIBLIOTECA LOCAL</Text>
                <Text style={styles.heroTitle}>Todo en un solo lugar.</Text>
                <Text style={styles.heroDescription}>Ordena por carpetas, oculta lo que sobra y dale play.</Text>
              </View>
              <View style={[styles.heroOrb, { backgroundColor: palette.primary }]}>
                <IconSymbol name="music.note" size={31} color="#10141B" />
              </View>
            </View>

            <View style={styles.actionRow}>
              <Pressable onPress={scanDevice} style={({ pressed }) => [styles.primaryAction, { backgroundColor: palette.primary }, pressed && styles.pressed]}>
                {isScanning ? <ActivityIndicator size="small" color="#10141B" /> : <IconSymbol name="arrow.clockwise" size={18} color="#10141B" />}
                <Text style={styles.primaryActionText}>{isScanning ? "Escaneando" : "Escanear"}</Text>
              </Pressable>
              <Pressable onPress={importFiles} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed]}>
                <IconSymbol name="plus" size={18} color={colors.foreground} />
                <Text style={styles.secondaryActionText}>Importar</Text>
              </Pressable>
            </View>
            <Text style={styles.scanStatus}>{lastScan}</Text>
            {carMode ? <View style={[styles.carModeBanner, { borderColor: palette.primary }]}><View style={[styles.carModeBannerIcon, { backgroundColor: palette.deep }]}><IconSymbol name="car.fill" size={22} color={palette.primary} /></View><View style={styles.carModeBannerCopy}><Text style={[styles.carModeBannerTitle, { color: palette.primary }]}>MODO COCHE ACTIVO</Text><Text style={styles.carModeBannerText}>Controles grandes y siguiente automático.</Text></View><View style={styles.carModeBannerActions}><Pressable onPress={() => setShowQueue(true)} style={styles.carModeQueueButton}><IconSymbol name="list.bullet" size={15} color={palette.primary} /><Text style={[styles.carModeQueueText, { color: palette.primary }]}>{queueItems.length}</Text></Pressable><Pressable onPress={toggleCarMode} style={[styles.carModeExitButton, { backgroundColor: palette.primary }]}><Text style={styles.carModeExitText}>Salir</Text></Pressable></View></View> : null}
            {!carMode && <>
            {continueItems.length ? (
              <View style={styles.continueSection}>
                <View style={styles.continueHeader}>
                  <Text style={styles.sectionTitle}>Continuar</Text>
                  <Text style={styles.continueHint}>Mantén presionado para quitar</Text>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.continueRow}>
                  {continueItems.map(({ item, position, duration, ratio }) => (
                    <Pressable
                      key={item.id}
                      onPress={() => playItem(item)}
                      onLongPress={() => clearProgress(item.id)}
                      accessibilityLabel={`Continuar ${item.title}`}
                      style={({ pressed }) => [styles.continueCard, pressed && styles.pressed]}
                    >
                      <View style={[styles.continueIcon, { backgroundColor: item.accent }]}>
                        <IconSymbol name={item.kind === "video" ? "video.fill" : "music.note"} size={16} color="#10141B" />
                      </View>
                      <Text style={styles.continueTitle} numberOfLines={2}>{item.title}</Text>
                      <Text style={styles.continueMeta} numberOfLines={1}>
                        {duration > 0 ? `Quedan ${Math.max(1, Math.round((duration - position) / 60))} min` : `Vas en ${formatDuration(position)}`}
                      </Text>
                      <View style={styles.continueTrack}><View style={[styles.continueFill, { width: `${Math.round(Math.min(Math.max(ratio, 0.03), 1) * 100)}%`, backgroundColor: palette.primary }]} /></View>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <View style={styles.searchBox}><IconSymbol name="magnifyingglass" size={17} color="#8490A3" /><TextInput value={search} onChangeText={setSearch} placeholder="Buscar canción, artista o carpeta" placeholderTextColor="#748196" style={styles.searchInput} returnKeyType="search" /></View>
            <View style={styles.viewModeRow}>
              <Text style={styles.sortLabel}>Mostrar</Text>
              <Pressable onPress={chooseAllItems} style={[styles.viewModePill, libraryView === "all" && { backgroundColor: palette.primary }]}><IconSymbol name="list.bullet" size={13} color={libraryView === "all" ? "#10141B" : "#8490A3"} /><Text style={[styles.viewModeText, libraryView === "all" && styles.viewModeTextActive]}>Lista completa</Text></Pressable>
              <Pressable onPress={() => setLibraryView("folders")} style={[styles.viewModePill, libraryView === "folders" && { backgroundColor: palette.primary }]}><IconSymbol name="folder.fill" size={13} color={libraryView === "folders" ? "#10141B" : "#8490A3"} /><Text style={[styles.viewModeText, libraryView === "folders" && styles.viewModeTextActive]}>Por carpetas</Text></Pressable>
            </View>
            <View style={styles.sortRow}><Text style={styles.sortLabel}>Ordenar</Text>{(["manual", "recent", "name", "duration"] as SortMode[]).map((value) => <Pressable key={value} onPress={() => setSortMode(value)} style={[styles.sortPill, sortMode === value && { backgroundColor: palette.deep }]}><Text style={[styles.sortText, sortMode === value && { color: palette.primary }]}>{value === "manual" ? "Mi orden" : value === "recent" ? "Recientes" : value === "name" ? "Nombre" : "Duración"}</Text></Pressable>)}</View>

            {libraryView === "folders" && <>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Carpetas visibles</Text>
                <Pressable onPress={() => router.push("/settings")}><Text style={[styles.seeAll, { color: palette.primary }]}>Gestionar</Text></Pressable>
              </View>
              <FlatList
                horizontal
                data={visibleFolders}
                keyExtractor={(folder) => folder.name}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.folderList}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => chooseFolder(item.name)}
                    style={({ pressed }) => [styles.folderCard, selectedFolder === item.name && { borderColor: palette.primary, backgroundColor: palette.soft }, pressed && styles.pressed]}
                  >
                    <FolderIcon excluded={false} />
                    <Text style={styles.folderName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.folderCount}>{`${item.count} archivos`}</Text>
                  </Pressable>
                )}
              />
            </>}
            </>}

            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Tu biblioteca</Text>
                <Text style={styles.sectionSubtitle}>{folderPending ? "Cargando…" : `${tracks.length} visibles · desliza ← para eliminar`}</Text>
              </View>
              <View style={styles.filterRow}>
                {(["todos", "audio", "video"] as Filter[]).map((value) => (
                  <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterPill, filter === value && { backgroundColor: palette.primary }]}>
                    <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{value === "todos" ? "Todo" : value === "audio" ? "Audio" : "Video"}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        }
        ListFooterComponent={
          <>
            {!carMode && <View style={styles.carModeCard}>
              <View style={[styles.carModeIcon, { backgroundColor: palette.deep }]}><IconSymbol name="car.fill" size={21} color={palette.primary} /></View>
              <View style={styles.carModeCopy}>
                <Text style={styles.carModeTitle}>Modo coche</Text>
                <Text style={styles.carModeDescription}>Controles grandes y reproducción continua.</Text>
              </View>
              <Pressable onPress={toggleCarMode} style={[styles.switch, carMode && { backgroundColor: palette.primary }]}>
                <View style={[styles.switchKnob, carMode && styles.switchKnobActive]} />
              </Pressable>
            </View>}
            <View style={{ height: selected && (selected.kind !== "video" || videoPlayerVisible) ? 80 : 30 }} />
          </>
        }
        ListEmptyComponent={<Text style={styles.emptyText}>{visibleItems.length ? "No hay archivos con este filtro." : "Tu biblioteca está vacía. Toca Escanear para cargar la música y los videos del teléfono, o añade una carpeta desde Ajustes."}</Text>}
      />

      {selected && (selected.kind !== "video" || videoPlayerVisible) && (
        <View style={[styles.nowPlaying, carMode && styles.nowPlayingCar]}>
          <View style={[styles.nowPlayingBuddy, carMode && styles.nowPlayingBuddyCar]}>
            <RhythmBuddy
              active={selected.kind === "video" ? videoPlaying : isPlaying || status.playing}
              seed={selected.id}
              size={carMode ? 60 : 48}
            />
          </View>
          <Pressable
            style={styles.nowPlayingCopy}
            disabled={selected.kind !== "audio"}
            onPress={() => setNowPlayingOpen(true)}
            accessibilityLabel="Abrir reproductor a pantalla completa"
          >
            <Text style={[styles.nowPlayingTitle, carMode && styles.nowPlayingTitleCar]} numberOfLines={1}>{selected.title}</Text>
            <Text style={[styles.nowPlayingMeta, carMode && styles.nowPlayingMetaCar]}>{selected.kind === "video" ? (videoPlaying ? "Reproduciendo video" : "Video en pausa") : isPlaying || status.playing ? (sleepTimerEndsAt ? `Reproduciendo · se apaga ${formatClock(sleepTimerEndsAt)}` : "Reproduciendo") : "En pausa"}</Text>
          </Pressable>
          {selected.kind === "audio" ? (
            <>
              <View style={[styles.audioMiniActions, carMode && styles.audioMiniActionsCar]}>
                <Pressable accessibilityLabel="Pista anterior" onPress={() => playRelative(-1)} style={[styles.miniUtilityButton, carMode && styles.miniUtilityButtonCar]}><Text style={[styles.miniNavText, { color: palette.primary }]}>‹</Text></Pressable>
                <Pressable accessibilityLabel={isPlaying || status.playing ? "Pausar" : "Reproducir"} onPress={togglePlayback} style={({ pressed }) => [styles.miniPlayButton, carMode && styles.miniPlayButtonCar, { backgroundColor: palette.primary }, pressed && styles.pressed]}><IconSymbol name={isPlaying || status.playing ? "pause.fill" : "play.fill"} size={carMode ? 21 : 17} color="#10141B" /></Pressable>
                <Pressable accessibilityLabel="Pista siguiente" onPress={() => playRelative(1)} style={[styles.miniUtilityButton, carMode && styles.miniUtilityButtonCar]}><Text style={[styles.miniNavText, { color: palette.primary }]}>›</Text></Pressable>
                <Pressable accessibilityLabel="Abrir cola de reproducción" onPress={() => setShowQueue(true)} style={styles.miniQueueButton}><IconSymbol name="list.bullet" size={14} color={palette.primary} /><Text style={[styles.miniQueueLabel, { color: palette.primary }]}>Cola</Text><Text style={[styles.miniQueueText, { color: palette.primary }]}>{queueItems.length}</Text></Pressable>
              </View>
              <Slider style={styles.miniProgressSlider} minimumValue={0} maximumValue={Math.max(status.duration || selected.duration || 1, 1)} value={Math.min(status.currentTime || 0, status.duration || selected.duration || 1)} minimumTrackTintColor={palette.primary} maximumTrackTintColor="#526074" thumbTintColor={palette.primary} onSlidingComplete={(value) => player.seekTo(value)} />
            </>
          ) : (
            <View style={styles.videoMiniActions}>
              <Pressable onPress={() => setShowQueue(true)} accessibilityLabel="Abrir cola de reproducción" style={styles.videoMiniQueue}>
                <IconSymbol name="list.bullet" size={15} color={palette.primary} />
                <Text style={[styles.miniQueueLabel, { color: palette.primary }]}>Cola</Text>
                <Text style={[styles.videoMiniQueueText, { color: palette.primary }]}>{queueItems.length}</Text>
              </Pressable>
              <IconSymbol name="chevron.right" size={19} color="#8490A3" />
            </View>
          )}
        </View>
      )}
      <Modal visible={Boolean(deleteCandidate)} transparent animationType="fade" onRequestClose={() => !isDeleting && setDeleteCandidate(null)}>
        <Pressable style={styles.deleteBackdrop} onPress={() => !isDeleting && setDeleteCandidate(null)}>
          <Pressable style={styles.deleteSheet} onPress={(event) => event.stopPropagation()}>
            <View style={styles.deleteIcon}><IconSymbol name="trash.fill" size={22} color="#FFFFFF" /></View>
            <Text style={styles.deleteTitle}>{deleteCandidate?.kind === "video" ? "Eliminar video" : "Eliminar canción"}</Text>
            <Text style={styles.deleteName} numberOfLines={2}>{deleteCandidate?.title}</Text>
            <Text style={styles.deleteDescription}>
              {deleteCandidate && canDeleteMediaFromDevice(deleteCandidate)
                ? "Puedes quitarlo solo de la biblioteca o borrar el archivo del dispositivo. El borrado del dispositivo no se puede deshacer."
                : "Este archivo puede quitarse de la biblioteca de Mi Música. Podrás recuperarlo desde Ajustes o escanearlo nuevamente."}
            </Text>
            {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
            <View style={styles.deleteActions}>
              <Pressable disabled={isDeleting} onPress={() => setDeleteCandidate(null)} style={styles.deleteCancelButton}><Text style={styles.deleteCancelText}>Cancelar</Text></Pressable>
              <Pressable disabled={isDeleting} onPress={removeOnlyFromLibrary} style={styles.deleteHideButton}><Text style={styles.deleteHideText}>Quitar de la lista</Text></Pressable>
            </View>
            {deleteCandidate && canDeleteMediaFromDevice(deleteCandidate) ? (
              <Pressable disabled={isDeleting} onPress={deleteFromDevice} style={[styles.deleteDeviceButton, isDeleting && styles.deleteButtonDisabled]}>
                {isDeleting ? <ActivityIndicator size="small" color="#FFFFFF" /> : <IconSymbol name="trash.fill" size={16} color="#FFFFFF" />}
                <Text style={styles.deleteDeviceText}>{isDeleting ? "Eliminando…" : "Borrar del dispositivo"}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
      {selected?.kind === "audio" ? (
        <NowPlayingSheet
          visible={nowPlayingOpen}
          onClose={() => setNowPlayingOpen(false)}
          item={selected}
          playing={isPlaying || status.playing}
          position={status.currentTime || 0}
          duration={status.duration || selected.duration || 0}
          onSeek={(value) => player.seekTo(value)}
          onToggle={togglePlayback}
          onPrevious={() => playRelative(-1)}
          onNext={() => playRelative(1)}
          shuffle={shuffle}
          onShuffle={() => setShuffle((value) => !value)}
          repeatMode={repeatMode}
          onRepeat={cycleRepeat}
          favorite={favorites.includes(selected.id)}
          onFavorite={() => toggleFavorite(selected.id)}
          watched={Boolean(playbackMemory.watched[selected.id])}
          onToggleWatched={() => toggleWatched(selected)}
          queueCount={queueItems.length}
          onOpenQueue={() => { setNowPlayingOpen(false); setShowQueue(true); }}
          statusText={sleepTimerEndsAt ? `Se apaga a las ${formatClock(sleepTimerEndsAt)}` : ""}
        />
      ) : null}
      <Modal visible={showQueue} transparent animationType="slide" onRequestClose={() => setShowQueue(false)}><View style={styles.queueBackdrop}><View style={styles.queueSheet}><View style={styles.queueHeader}><View><Text style={styles.queueTitle}>Cola de reproducción</Text><Text style={styles.queueSubtitle}>{queueItems.length} pistas · aquí se reproducen después · arrastra ☰ para ordenar</Text></View><Pressable onPress={() => setShowQueue(false)}><Text style={[styles.closeQueue, { color: palette.primary }]}>Cerrar</Text></Pressable></View><View style={styles.queueModes}><Pressable onPress={() => setShuffle((value) => !value)} style={[styles.queueModeButton, shuffle && { backgroundColor: palette.primary }]}><IconSymbol name="shuffle" size={15} color={shuffle ? "#10141B" : palette.primary} /><Text style={[styles.queueModeText, shuffle && styles.queueModeTextActive, !shuffle && { color: palette.primary }]}>Aleatorio</Text></Pressable><Pressable onPress={cycleRepeat} style={[styles.queueModeButton, repeatMode !== "off" && { backgroundColor: palette.primary }]}><IconSymbol name="repeat" size={15} color={repeatMode !== "off" ? "#10141B" : palette.primary} /><Text style={[styles.queueModeText, repeatMode !== "off" && styles.queueModeTextActive, repeatMode === "off" && { color: palette.primary }]}>{repeatMode === "one" ? "Una" : repeatMode === "all" ? "Todas" : "Repetir"}</Text></Pressable></View><FlatList data={queueItems} keyExtractor={(item) => item.id} renderItem={({ item, index }) => <QueueRow item={item} index={index} active={item.id === selected?.id} onMove={(from, direction) => moveInQueue(queueItems[from].id, direction)} onRemove={removeFromQueue} />} ListEmptyComponent={<Text style={styles.emptyText}>La cola está vacía. Añade pistas con el icono de lista.</Text>} /></View></View></Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: LIST_PADDING_TOP, paddingBottom: 28 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 },
  eyebrow: { color: "#8D9AAD", fontSize: 11, fontWeight: "800", letterSpacing: 2.3, marginBottom: 8 },
  title: { color: "#F2F5F7", fontSize: 29, lineHeight: 34, fontWeight: "800", letterSpacing: -0.8 },
  titleAccent: { color: "#BFA7FF" },
  headerButton: { width: 42, height: 42, borderRadius: 15, borderWidth: 1, borderColor: "#2B3444", alignItems: "center", justifyContent: "center" },
  heroCard: { minHeight: 174, borderRadius: 26, backgroundColor: "#202938", overflow: "hidden", padding: 22, flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  heroGlow: { position: "absolute", width: 190, height: 190, borderRadius: 95, backgroundColor: "#3F315A", right: -62, top: -70, opacity: 0.72 },
  heroCopy: { maxWidth: "72%" },
  heroKicker: { color: "#BFA7FF", fontWeight: "800", fontSize: 10, letterSpacing: 1.5, marginBottom: 12 },
  heroTitle: { color: "#F5F7F8", fontSize: 24, lineHeight: 28, fontWeight: "800", letterSpacing: -0.4, marginBottom: 8 },
  heroDescription: { color: "#A6B1C0", fontSize: 13, lineHeight: 19 },
  heroOrb: { alignSelf: "center", width: 63, height: 63, borderRadius: 32, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center", transform: [{ rotate: "-12deg" }] },
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 7 },
  primaryAction: { flex: 1, height: 48, borderRadius: 15, backgroundColor: "#BFA7FF", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  primaryActionText: { color: "#10141B", fontSize: 14, fontWeight: "800" },
  secondaryAction: { flex: 1, height: 48, borderRadius: 15, borderWidth: 1, borderColor: "#344052", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  secondaryActionText: { color: "#E6EBF0", fontSize: 14, fontWeight: "700" },
  scanStatus: { color: "#748196", fontSize: 11, marginBottom: 23 },
  searchBox: { height: 46, borderRadius: 14, backgroundColor: "#1D2531", borderWidth: 1, borderColor: "#2A3444", flexDirection: "row", alignItems: "center", paddingHorizontal: 13, gap: 8, marginBottom: 10 },
  searchInput: { flex: 1, color: "#EAF0F2", fontSize: 13, paddingVertical: 0 },
  viewModeRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  viewModePill: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 9, backgroundColor: "#1C2430", paddingHorizontal: 9, paddingVertical: 7 },
  viewModePillActive: { backgroundColor: "#BFA7FF" },
  viewModeText: { color: "#8090A4", fontSize: 10, fontWeight: "800" },
  viewModeTextActive: { color: "#10141B" },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 22 },
  sortLabel: { color: "#748196", fontSize: 10, fontWeight: "800", marginRight: 2 },
  sortPill: { borderRadius: 9, backgroundColor: "#1C2430", paddingHorizontal: 9, paddingVertical: 6 },
  sortPillActive: { backgroundColor: "#3F315A" },
  sortText: { color: "#8090A4", fontSize: 10, fontWeight: "700" },
  sortTextActive: { color: "#BFA7FF" },
  sectionHeading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 13 },
  sectionTitle: { color: "#F2F5F7", fontSize: 18, fontWeight: "800", letterSpacing: -0.2 },
  sectionSubtitle: { color: "#748196", fontSize: 11, marginTop: 3 },
  seeAll: { color: "#BFA7FF", fontSize: 12, fontWeight: "700" },
  folderList: { gap: 10, paddingBottom: 26 },
  folderCard: { width: 142, minHeight: 116, borderRadius: 18, padding: 13, backgroundColor: "#1D2531", borderWidth: 1, borderColor: "#2A3444" },
  folderCardSelected: { borderColor: "#BFA7FF", backgroundColor: "#2D2540" },
  folderIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center", marginBottom: 11 },
  folderIconMuted: { backgroundColor: "#323B4A" },
  folderName: { color: "#EAF0F2", fontSize: 13, fontWeight: "800" },
  folderNameMuted: { color: "#9AA6B6" },
  folderCount: { color: "#748196", fontSize: 11, marginTop: 4 },
  filterRow: { flexDirection: "row", gap: 5 },
  filterPill: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: "#1C2430" },
  filterPillActive: { backgroundColor: "#BFA7FF" },
  filterText: { color: "#8090A4", fontSize: 10, fontWeight: "700" },
  filterTextActive: { color: "#10141B" },
  swipeRow: { position: "relative", overflow: "hidden", borderRadius: 17, marginBottom: TRACK_ROW_GAP },
  deleteReveal: { position: "absolute", top: 0, right: 0, bottom: 0, width: 86, backgroundColor: "#D94343", alignItems: "center", justifyContent: "center", gap: 4 },
  deleteRevealPressed: { backgroundColor: "#B91C1C" },
  deleteRevealText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  trackRow: { height: TRACK_ROW_HEIGHT, borderRadius: 17, paddingHorizontal: 10, paddingVertical: 9, flexDirection: "row", alignItems: "center", backgroundColor: "#151B24" },
  trackRowCar: { height: TRACK_ROW_HEIGHT_CAR, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 19 },
  trackRowActive: { backgroundColor: "#1D2732" },
  trackArtwork: { width: 49, height: 49, borderRadius: 14, alignItems: "center", justifyContent: "center", marginRight: 12 },
  trackArtworkCar: { width: 61, height: 61, borderRadius: 18, marginRight: 14 },
  trackMeta: { flex: 1, minWidth: 0 },
  trackTitle: { color: "#EAF0F2", fontSize: 14, fontWeight: "800", marginBottom: 4 },
  trackTitleCar: { fontSize: 16, marginBottom: 5 },
  trackArtist: { color: "#7F8DA0", fontSize: 11 },
  trackDuration: { color: "#7F8DA0", fontSize: 11, marginHorizontal: 9 },
  trackDurationCar: { fontSize: 13, marginHorizontal: 11 },
  libraryOrderControls: { flexDirection: "row", alignItems: "center", gap: 3, marginRight: 4 },
  libraryOrderButton: { width: 23, height: 27, borderRadius: 7, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  libraryOrderButtonText: { color: "#BFA7FF", fontSize: 14, fontWeight: "900" },
  disabled: { opacity: 0.35 },
  iconButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  iconButtonCar: { width: 38, height: 38 },
  pressed: { opacity: 0.68, transform: [{ scale: 0.98 }] },
  videoFrame: { marginTop: 17, marginBottom: 20, borderRadius: 20, overflow: "hidden", backgroundColor: "#1D2531", borderWidth: 1, borderColor: "#2A3444" },
  videoFrameSticky: { marginTop: 8, marginBottom: 10, borderRadius: 17, zIndex: 10, elevation: 8, shadowColor: "#000000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.28, shadowRadius: 8 },
  videoFrameMini: { width: 180, alignSelf: "flex-end", marginTop: 6, marginBottom: 6, borderRadius: 14 },
  videoFrameMiniLeft: { alignSelf: "flex-start" },
  videoFrameMiniRight: { alignSelf: "flex-end" },
  videoDock: { width: "100%", zIndex: 20, elevation: 10, backgroundColor: "#151B24" },
  libraryList: { flex: 1 },
  videoSurface: { height: 220, backgroundColor: "#0D1117", position: "relative" },
  videoSurfaceSticky: { height: 190 },
  videoSurfaceMini: { height: 102 },
  video: { width: "100%", height: "100%" },
  videoLoadingOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 4, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "rgba(13,17,23,0.72)" },
  videoLoadingText: { color: "#C8D2DE", fontSize: 11, fontWeight: "700" },
  videoErrorOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 6, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20, backgroundColor: "rgba(13,17,23,0.84)" },
  videoErrorText: { color: "#EAF0F2", fontSize: 12, fontWeight: "800", textAlign: "center" },
  videoRetryButton: { borderRadius: 9, backgroundColor: "#BFA7FF", paddingHorizontal: 13, paddingVertical: 8 },
  videoRetryText: { color: "#10141B", fontSize: 11, fontWeight: "900" },
  videoResumeNotice: { position: "absolute", left: 12, bottom: 12, zIndex: 5, borderRadius: 9, backgroundColor: "rgba(16,20,27,0.86)", paddingHorizontal: 10, paddingVertical: 6 },
  videoResumeText: { color: "#BFA7FF", fontSize: 10, fontWeight: "800" },
  videoTapZone: { position: "absolute", top: 0, bottom: 0, width: "50%", zIndex: 2 },
  videoTapZoneLeft: { left: 0 },
  videoTapZoneRight: { right: 0 },
  videoOverlayControls: { ...StyleSheet.absoluteFillObject, zIndex: 3 },
  videoWindowActions: { position: "absolute", top: 8, right: 8, zIndex: 7, flexDirection: "row", alignItems: "center", gap: 5 },
  videoWindowButton: { width: 29, height: 29, borderRadius: 9, backgroundColor: "rgba(16,20,27,0.86)", alignItems: "center", justifyContent: "center" },
  videoWindowGlyph: { color: "#EAF0F2", fontSize: 15, lineHeight: 17, fontWeight: "900" },
  videoOverlayRow: { ...StyleSheet.absoluteFillObject, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 26 },
  videoOverlayRowMini: { gap: 12 },
  videoOverlayPlay: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center" },
  videoOverlayPlayMini: { width: 38, height: 38, borderRadius: 19 },
  videoOverlaySkip: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(10, 14, 20, 0.55)", alignItems: "center", justifyContent: "center" },
  videoOverlaySkipMini: { width: 32, height: 32, borderRadius: 16 },
  videoSeekFeedback: { position: "absolute", top: "50%", marginTop: -22, minWidth: 54, height: 44, borderRadius: 22, backgroundColor: "rgba(16,20,27,0.82)", alignItems: "center", justifyContent: "center" },
  videoSeekFeedbackLeft: { left: 24 },
  videoSeekFeedbackRight: { right: 24 },
  videoSeekFeedbackText: { color: "#BFA7FF", fontSize: 14, fontWeight: "900" },
  videoControls: { paddingHorizontal: 12, paddingTop: 7, paddingBottom: 8, backgroundColor: "#1D2531" },
  videoProgressLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  videoProgressTime: { color: "#DCE5EA", fontSize: 9, minWidth: 27, textAlign: "center" },
  videoSlider: { flex: 1, height: 22 },
  videoSingleControlRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 2 },
  videoSkipButton: { minWidth: 42, height: 27, borderRadius: 8, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  videoSkipText: { color: "#BFA7FF", fontSize: 11, fontWeight: "800" },
  videoSoundButton: { width: 29, height: 27, borderRadius: 8, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  videoSoundButtonActive: { backgroundColor: "#BFA7FF" },
  videoSpeedLabelInline: { color: "#91A0B2", fontSize: 8, fontWeight: "700", marginLeft: 2 },
  videoSpeedPill: { minWidth: 36, height: 27, borderRadius: 8, paddingHorizontal: 6, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  videoSpeedPillActive: { backgroundColor: "#BFA7FF" },
  videoSpeedText: { color: "#C9D2DC", fontSize: 9, fontWeight: "800" },
  videoSpeedTextActive: { color: "#10141B" },
  videoAudioStatus: { color: "#91A0B2", fontSize: 9, textAlign: "center", marginTop: 5 },
  videoBadge: { position: "absolute", top: 12, left: 12, borderRadius: 8, backgroundColor: "rgba(16,20,27,0.78)", paddingHorizontal: 9, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 5 },
  videoBadgeText: { color: "#BFA7FF", fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },
  videoMiniHint: { position: "absolute", left: 7, bottom: 7, zIndex: 7, borderRadius: 7, backgroundColor: "rgba(16,20,27,0.78)", paddingHorizontal: 6, paddingVertical: 3 },
  videoMiniHintText: { color: "#BFA7FF", fontSize: 7, fontWeight: "800" },
  carModeBanner: { minHeight: 66, borderRadius: 17, backgroundColor: "#202938", borderWidth: 1, padding: 10, flexDirection: "row", alignItems: "center", marginBottom: 10 },
  carModeBannerIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center", marginRight: 10 },
  carModeBannerCopy: { flex: 1, minWidth: 0 },
  carModeBannerTitle: { fontSize: 10, fontWeight: "900", letterSpacing: 0.8, marginBottom: 3 },
  carModeBannerText: { color: "#A6B1C0", fontSize: 10 },
  carModeBannerActions: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: 7 },
  carModeQueueButton: { minWidth: 30, height: 30, borderRadius: 9, backgroundColor: "#1D2531", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 2, paddingHorizontal: 5 },
  carModeQueueText: { fontSize: 9, fontWeight: "900" },
  carModeExitButton: { height: 30, borderRadius: 9, paddingHorizontal: 9, alignItems: "center", justifyContent: "center" },
  carModeExitText: { color: "#10141B", fontSize: 10, fontWeight: "900" },
  carModeCard: { borderRadius: 19, backgroundColor: "#1D2531", padding: 14, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#2A3444" },
  carModeIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#3A2D50", alignItems: "center", justifyContent: "center", marginRight: 11 },
  carModeCopy: { flex: 1 },
  carModeTitle: { color: "#EAF0F2", fontSize: 13, fontWeight: "800" },
  carModeDescription: { color: "#7F8DA0", fontSize: 11, marginTop: 4 },
  switch: { width: 42, height: 25, borderRadius: 14, padding: 3, backgroundColor: "#3A4657", justifyContent: "center" },
  switchActive: { backgroundColor: "#BFA7FF" },
  switchKnob: { width: 19, height: 19, borderRadius: 10, backgroundColor: "#E6EBF0" },
  switchKnobActive: { alignSelf: "flex-end", backgroundColor: "#10141B" },
  emptyText: { color: "#8D9AAD", fontSize: 13, textAlign: "center", paddingVertical: 24 },
  nowPlaying: { position: "absolute", left: 15, right: 15, bottom: 10, height: 66, borderRadius: 17, backgroundColor: "#273242", borderWidth: 1, borderColor: "#3C4A5D", paddingHorizontal: 9, paddingTop: 7, paddingBottom: 10, flexDirection: "row", alignItems: "center" },
  nowPlayingCar: { height: 88, left: 10, right: 10, borderRadius: 21, paddingHorizontal: 12, paddingVertical: 10 },
  nowPlayingVideo: { minHeight: 64, borderRadius: 17, paddingVertical: 7, flexWrap: "nowrap" },
  watchedBadge: { position: "absolute", right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: "#4ADE80", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#151B24" },
  rowProgressTrack: { position: "absolute", left: 12, right: 12, bottom: 5, height: 3, borderRadius: 2, backgroundColor: "rgba(148, 163, 184, 0.18)", overflow: "hidden" },
  rowProgressFill: { height: 3, borderRadius: 2 },
  continueSection: { marginBottom: 16 },
  continueHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 10 },
  continueHint: { color: "#748196", fontSize: 11, fontWeight: "600" },
  continueRow: { gap: 10, paddingRight: 4 },
  continueCard: { width: 150, padding: 12, borderRadius: 16, backgroundColor: "#1D2430", borderWidth: 1, borderColor: "#283243" },
  continueIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 9 },
  continueTitle: { color: "#F2F5F7", fontSize: 13, fontWeight: "800", lineHeight: 17, minHeight: 34 },
  continueMeta: { color: "#8490A3", fontSize: 11, fontWeight: "600", marginTop: 4, marginBottom: 8 },
  continueTrack: { height: 4, borderRadius: 2, backgroundColor: "#2B3545", overflow: "hidden" },
  continueFill: { height: 4, borderRadius: 2 },
  npScreen: { flex: 1, backgroundColor: "#05070D", paddingHorizontal: 22, overflow: "hidden" },
  npTopBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  npTopCopy: { flex: 1, alignItems: "center", paddingHorizontal: 10 },
  npEyebrow: { color: "#7C8899", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  npFolder: { color: "#E6EDF5", fontSize: 14, fontWeight: "700", marginTop: 2 },
  npRoundButton: { minWidth: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4, paddingHorizontal: 10 },
  npQueueCount: { color: "#E6EDF5", fontSize: 12, fontWeight: "800" },
  npRingWrap: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 220 },
  npInfoRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  npTitle: { color: "#F8FAFC", fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  npArtist: { color: "#9AA7B8", fontSize: 15, fontWeight: "600", marginTop: 4 },
  npIconButton: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  npSlider: { width: "100%", height: 34 },
  npTimes: { flexDirection: "row", justifyContent: "space-between", marginTop: -4, paddingHorizontal: 4 },
  npTime: { color: "#7C8899", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  npControls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, marginBottom: 20 },
  npSideButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  npSkipButton: { width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  npPlayButton: { width: 78, height: 78, borderRadius: 39, alignItems: "center", justifyContent: "center" },
  npFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 40 },
  npChip: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14, height: 38, borderRadius: 19, borderWidth: 1, borderColor: "#2B3545" },
  npChipText: { color: "#9AA7B8", fontSize: 13, fontWeight: "700" },
  npStatus: { color: "#7C8899", fontSize: 12, fontWeight: "600" },
  nowPlayingBuddy: { marginRight: 9 },
  nowPlayingBuddyCar: { marginRight: 12 },
  nowPlayingArtwork: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", marginRight: 9 },
  nowPlayingArtworkCar: { width: 58, height: 58, borderRadius: 17, marginRight: 12 },
  nowPlayingArtworkVideo: { width: 42, height: 42, borderRadius: 12 },
  nowPlayingCopy: { flex: 1, minWidth: 0 },
  nowPlayingTitle: { color: "#F1F5F7", fontSize: 13, fontWeight: "800", marginBottom: 4 },
  nowPlayingTitleCar: { fontSize: 16, marginBottom: 5 },
  nowPlayingMeta: { color: "#91A0B2", fontSize: 10 },
  nowPlayingMetaCar: { fontSize: 11 },
  audioMiniActions: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: 7 },
  audioMiniActionsCar: { gap: 7, marginLeft: 8 },
  miniUtilityButton: { width: 27, height: 30, borderRadius: 9, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  miniUtilityButtonCar: { width: 40, height: 42, borderRadius: 12 },
  miniNavText: { color: "#BFA7FF", fontSize: 21, lineHeight: 22, fontWeight: "700" },
  miniPlayButton: { width: 35, height: 35, borderRadius: 18, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center" },
  miniPlayButtonCar: { width: 50, height: 50, borderRadius: 25 },
  miniQueueButton: { height: 30, minWidth: 58, borderRadius: 9, paddingHorizontal: 6, backgroundColor: "#1D2531", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3 },
  miniQueueLabel: { fontSize: 9, fontWeight: "900" },
  miniQueueText: { color: "#BFA7FF", fontSize: 9, fontWeight: "800" },
  miniProgressSlider: { position: "absolute", left: 58, right: 9, bottom: -1, height: 15 },
  videoMiniActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  videoMiniQueue: { height: 30, minWidth: 42, borderRadius: 9, paddingHorizontal: 8, backgroundColor: "#1D2531", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  videoMiniQueueText: { color: "#BFA7FF", fontSize: 10, fontWeight: "800" },
  deleteBackdrop: { flex: 1, backgroundColor: "rgba(6,9,14,0.82)", justifyContent: "flex-end", padding: 16 },
  deleteSheet: { borderRadius: 24, backgroundColor: "#202938", borderWidth: 1, borderColor: "#3C4A5D", padding: 20 },
  deleteIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: "#D94343", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  deleteTitle: { color: "#F5F7F8", fontSize: 20, fontWeight: "900", marginBottom: 5 },
  deleteName: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", marginBottom: 9 },
  deleteDescription: { color: "#A6B1C0", fontSize: 12, lineHeight: 18, marginBottom: 14 },
  deleteError: { color: "#FDA4AF", fontSize: 11, lineHeight: 16, marginBottom: 12 },
  deleteActions: { flexDirection: "row", gap: 8 },
  deleteCancelButton: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, borderColor: "#445166", alignItems: "center", justifyContent: "center" },
  deleteCancelText: { color: "#CBD5E1", fontSize: 12, fontWeight: "800" },
  deleteHideButton: { flex: 1, height: 42, borderRadius: 12, backgroundColor: "#354254", alignItems: "center", justifyContent: "center" },
  deleteHideText: { color: "#BFA7FF", fontSize: 12, fontWeight: "800" },
  deleteDeviceButton: { height: 44, borderRadius: 12, backgroundColor: "#D94343", marginTop: 9, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  deleteButtonDisabled: { opacity: 0.62 },
  deleteDeviceText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  playButton: { width: 39, height: 39, borderRadius: 20, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center" },
  playerControls: { flexBasis: "100%", flexGrow: 0, flexShrink: 0, marginLeft: 0, marginTop: 4 },
  progressLine: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 2 },
  progressTime: { color: "#91A0B2", fontSize: 9, minWidth: 26, textAlign: "center" },
  slider: { flex: 1, height: 28 },
  controlRow: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 7 },
  skipButton: { width: 36, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#354254" },
  skipText: { color: "#BFA7FF", fontSize: 11, fontWeight: "800" },
  navText: { color: "#BFA7FF", fontSize: 24, lineHeight: 25, fontWeight: "700" },
  utilityButton: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#354254" },
  utilityButtonActive: { backgroundColor: "#BFA7FF" },
  queueButton: { position: "absolute", right: 18, bottom: 165, borderRadius: 12, backgroundColor: "#1D2531", borderWidth: 1, borderColor: "#3C4A5D", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  queueButtonText: { color: "#BFA7FF", fontSize: 10, fontWeight: "800" },
  queueBackdrop: { flex: 1, backgroundColor: "rgba(8,12,18,0.78)", justifyContent: "flex-end" },
  queueSheet: { maxHeight: "78%", backgroundColor: "#202938", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderWidth: 1, borderColor: "#3C4A5D" },
  queueHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  queueModes: { flexDirection: "row", gap: 8, marginBottom: 12 },
  queueModeButton: { flex: 1, height: 36, borderRadius: 10, backgroundColor: "#354254", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  queueModeButtonActive: { backgroundColor: "#BFA7FF" },
  queueModeText: { color: "#BFA7FF", fontSize: 10, fontWeight: "800" },
  queueModeTextActive: { color: "#10141B" },
  queueTitle: { color: "#F2F5F7", fontSize: 18, fontWeight: "900" },
  queueSubtitle: { color: "#91A0B2", fontSize: 10, marginTop: 4 },
  closeQueue: { color: "#BFA7FF", fontSize: 11, fontWeight: "800" },
  queueRow: { flexDirection: "row", alignItems: "center", padding: 9, borderRadius: 13, backgroundColor: "#1D2531", marginBottom: 7 },
  queueRowActive: { backgroundColor: "#3F315A", borderWidth: 1, borderColor: "#BFA7FF" },
  queueArtwork: { width: 35, height: 35, borderRadius: 10, alignItems: "center", justifyContent: "center", marginRight: 9 },
  queueCopy: { flex: 1, minWidth: 0 },
  queueItemTitle: { color: "#EAF0F2", fontSize: 12, fontWeight: "800" },
  queueItemMeta: { color: "#7F8DA0", fontSize: 9, marginTop: 3 },
  queueMove: { color: "#BFA7FF", fontSize: 19, fontWeight: "800", paddingHorizontal: 7 },
  queueDisabled: { color: "#475467" },
  queueRemove: { color: "#FB7185", fontSize: 22, paddingHorizontal: 6 },
  dragHandle: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#354254", marginHorizontal: 4 },
  dragHandleText: { color: "#BFA7FF", fontSize: 16, fontWeight: "900" },
});
