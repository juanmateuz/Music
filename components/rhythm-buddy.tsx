import AsyncStorage from "@react-native-async-storage/async-storage";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { SpectrumRing } from "./spectrum-ring";

/**
 * Animación de la barra inferior: ecualizador circular de colores (por defecto), un muñeco
 * que baila o una cara que rebota y cambia de color.
 *
 * El ritmo es SIMULADO: leer los bajos/altos reales en Android exige el permiso de
 * micrófono (API Visualizer) y no funciona con videos, así que se genera un compás
 * propio por canción (tempo distinto para cada pista, golpes fuertes en 1 y 3 = "bajos",
 * suaves en 2 y 4 = "altos"). Se mueve solo mientras suena y descansa en pausa.
 * Tocarlo alterna ecualizador → muñeco → cara (se recuerda la elección).
 */

type BuddyMode = "ring" | "dancer" | "face";
const MODES: BuddyMode[] = ["ring", "dancer", "face"];
const MODE_KEY = "nexo-music/rhythm-buddy";

// Colores: cálidos para golpes fuertes (bajos), fríos para golpes suaves (altos).
const BASS_COLORS = ["#FB7185", "#F97316", "#FACC15"];
const TREBLE_COLORS = ["#22D3EE", "#A78BFA", "#4ADE80"];

function hashTempo(seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  return 96 + (Math.abs(hash) % 37); // 96–132 BPM
}

function RhythmBuddyBase({ active, seed, size = 48 }: { active: boolean; seed: string; size?: number }) {
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState<BuddyMode>("ring");

  const bounce = useSharedValue(0); // 0..1 en cada golpe
  const sway = useSharedValue(0); // -1..1, alterna lado a lado
  const colorFrom = useSharedValue(0); // índice de color animado (0..5)
  const blink = useSharedValue(1);
  const ring = useSharedValue(1); // 1 = anillo invisible (reposo)
  const beatRef = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY)
      .then((stored) => {
        if (stored === "face" || stored === "dancer" || stored === "ring") setMode(stored);
      })
      .catch(() => undefined);
  }, []);

  const toggleMode = useCallback(() => {
    setMode((current) => {
      const next = MODES[(MODES.indexOf(current) + 1) % MODES.length];
      AsyncStorage.setItem(MODE_KEY, next).catch(() => undefined);
      return next;
    });
  }, []);

  // Parpadeo de la cara cada ~3 s.
  useEffect(() => {
    if (reduceMotion) return;
    blink.value = withRepeat(
      withSequence(withTiming(1, { duration: 2800 }), withTiming(0.12, { duration: 70 }), withTiming(1, { duration: 90 })),
      -1,
    );
    return () => cancelAnimation(blink);
  }, [blink, reduceMotion]);

  // Motor de ritmo.
  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(bounce);
      cancelAnimation(sway);
      cancelAnimation(ring);
      bounce.value = withTiming(0, { duration: 300 });
      sway.value = withTiming(0, { duration: 300 });
      ring.value = withTiming(1, { duration: 300 });
      return;
    }
    const bpm = hashTempo(seed);
    const beatMs = Math.round(60000 / bpm);
    const hit = () => {
      const beat = beatRef.current % 4;
      beatRef.current += 1;
      const strong = beat === 0 || beat === 2;
      const intensity = strong ? 0.8 + Math.random() * 0.2 : 0.4 + Math.random() * 0.3;
      const up = Math.min(110, beatMs * 0.25);
      bounce.value = withSequence(
        withTiming(intensity, { duration: up, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: beatMs - up, easing: Easing.inOut(Easing.quad) }),
      );
      sway.value = withTiming(beat % 2 === 0 ? 1 : -1, { duration: beatMs * 0.9, easing: Easing.inOut(Easing.sin) });
      const palette = strong ? 0 : 3;
      colorFrom.value = withTiming(palette + Math.floor(Math.random() * 3), { duration: beatMs * 0.6 });
      if (strong) {
        ring.value = 0;
        ring.value = withTiming(1, { duration: beatMs * 1.4, easing: Easing.out(Easing.cubic) });
      }
    };
    hit();
    const timer = setInterval(hit, beatMs);
    return () => clearInterval(timer);
  }, [active, bounce, colorFrom, reduceMotion, ring, seed, sway]);

  const scale = size / 48;
  const allColors = [...BASS_COLORS, ...TREBLE_COLORS];

  const tintStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(colorFrom.value, [0, 1, 2, 3, 4, 5], allColors),
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: (1 - ring.value) * 0.7,
    transform: [{ scale: 0.7 + ring.value * 0.6 }],
    borderColor: interpolateColor(colorFrom.value, [0, 1, 2, 3, 4, 5], allColors),
  }));

  // ---- Muñeco ----
  const dancerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -5 * bounce.value }, { rotate: `${sway.value * 7}deg` }],
  }));
  const headStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-sway.value * 14}deg` }, { translateY: bounce.value * 1.5 }] }));
  // Brazos cuelgan del hombro; en cada golpe suben (positivo = hacia la izquierda).
  const leftArmStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${25 + 115 * bounce.value + sway.value * 20}deg` }] }));
  const rightArmStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-25 - 115 * bounce.value + sway.value * 20}deg` }] }));
  const leftLegStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${12 + Math.max(0, sway.value) * 22}deg` }] }));
  const rightLegStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-12 + Math.min(0, sway.value) * 22}deg` }] }));

  // ---- Cara ----
  const faceStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -3 * bounce.value }, { scale: 1 + 0.12 * bounce.value }, { rotate: `${sway.value * 9}deg` }],
  }));
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));
  const mouthStyle = useAnimatedStyle(() => ({ height: 3 + 7 * bounce.value, width: 10 + 3 * bounce.value }));

  return (
    <Pressable
      onPress={toggleMode}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={mode === "ring" ? "Animación: ecualizador. Toca para cambiar" : mode === "dancer" ? "Animación: muñeco bailando. Toca para cambiar" : "Animación: cara animada. Toca para cambiar"}
      style={[styles.stage, mode === "ring" && styles.stageRing, { width: size, height: size, borderRadius: 13 * scale }]}
    >
      {mode !== "ring" && <Animated.View pointerEvents="none" style={[styles.ring, { width: 40 * scale, height: 40 * scale, borderRadius: 20 * scale }, ringStyle]} />}
      {mode === "ring" ? (
        <View pointerEvents="none">
          <SpectrumRing size={size} active={active && !reduceMotion} bounce={bounce} colorIndex={colorFrom} />
        </View>
      ) : mode === "dancer" ? (
        <Animated.View pointerEvents="none" style={[styles.dancer, { transform: [{ scale }] }]}>
          <Animated.View style={dancerStyle}>
            <View style={styles.dancerCanvas}>
              <Animated.View style={[styles.leg, styles.legLeft, leftLegStyle]} />
              <Animated.View style={[styles.leg, styles.legRight, rightLegStyle]} />
              <Animated.View style={[styles.body, tintStyle]} />
              <Animated.View style={[styles.arm, styles.armLeft, leftArmStyle]} />
              <Animated.View style={[styles.arm, styles.armRight, rightArmStyle]} />
              <Animated.View style={[styles.head, headStyle]}>
                <View style={[styles.dancerEye, { left: 3 }]} />
                <View style={[styles.dancerEye, { right: 3 }]} />
              </Animated.View>
            </View>
          </Animated.View>
        </Animated.View>
      ) : (
        <Animated.View pointerEvents="none" style={[styles.faceWrap, { transform: [{ scale }] }]}>
          <Animated.View style={[styles.face, tintStyle, faceStyle]}>
            <View style={styles.eyesRow}>
              <Animated.View style={[styles.eye, eyeStyle]} />
              <Animated.View style={[styles.eye, eyeStyle]} />
            </View>
            <View style={styles.cheeks}>
              <View style={styles.cheek} />
              <View style={styles.cheek} />
            </View>
            <Animated.View style={[styles.mouth, mouthStyle]} />
          </Animated.View>
        </Animated.View>
      )}
    </Pressable>
  );
}

export const RhythmBuddy = memo(RhythmBuddyBase);

const INK = "#0B1220";
const SKIN = "#F1F5F9";

const styles = StyleSheet.create({
  stageRing: { backgroundColor: "#05070D", borderColor: "#1B2433" },
  stage: { backgroundColor: "#13233A", alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: "#24405F" },
  ring: { position: "absolute", borderWidth: 2 },
  dancer: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  dancerCanvas: { width: 30, height: 40 },
  head: { position: "absolute", left: 9, top: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: SKIN },
  dancerEye: { position: "absolute", top: 5, width: 2, height: 2, borderRadius: 1, backgroundColor: INK },
  body: { position: "absolute", left: 10, top: 12, width: 10, height: 14, borderRadius: 4 },
  arm: { position: "absolute", top: 13, width: 3.5, height: 12, borderRadius: 2, backgroundColor: SKIN, transformOrigin: "50% 0%" },
  armLeft: { left: 8 },
  armRight: { left: 18.5 },
  leg: { position: "absolute", top: 24, width: 4, height: 14, borderRadius: 2, backgroundColor: "#CBD5E1", transformOrigin: "50% 0%" },
  legLeft: { left: 10.5 },
  legRight: { left: 15.5 },
  faceWrap: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  face: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", paddingTop: 2 },
  eyesRow: { flexDirection: "row", gap: 8, marginBottom: 2 },
  eye: { width: 4, height: 6, borderRadius: 2, backgroundColor: INK },
  cheeks: { flexDirection: "row", gap: 14, height: 3, marginBottom: 1 },
  cheek: { width: 4, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.45)" },
  mouth: { borderRadius: 6, backgroundColor: INK },
});
