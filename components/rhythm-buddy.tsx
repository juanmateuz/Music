import AsyncStorage from "@react-native-async-storage/async-storage";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import {
  Easing,
  cancelAnimation,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { SpectrumRing } from "./spectrum-ring";

/**
 * Ecualizador circular de la barra inferior (azul y verde).
 *
 * El ritmo es SIMULADO: leer los bajos/altos reales en Android exige el permiso de
 * micrófono (API Visualizer) y no funciona con videos, así que se genera un compás
 * propio por canción (tempo distinto para cada pista, golpes fuertes en 1 y 3 = "bajos",
 * suaves en 2 y 4 = "altos"). Se mueve solo mientras suena y descansa en pausa.
 *
 * Tocarlo lo apaga (queda quieto y atenuado) y tocarlo otra vez lo enciende.
 * La elección se recuerda.
 */

const ENABLED_KEY = "nexo-music/rhythm-buddy";

function hashTempo(seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  return 96 + (Math.abs(hash) % 37); // 96–132 BPM
}

function RhythmBuddyBase({ active, seed, size = 48, bare = false }: { active: boolean; seed: string; size?: number; bare?: boolean }) {
  const reduceMotion = useReducedMotion();
  const [enabled, setEnabled] = useState(true);

  const bounce = useSharedValue(0); // 0..1 en cada golpe
  const colorIndex = useSharedValue(0); // 0 = azul … 1 = verde
  const beatRef = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(ENABLED_KEY)
      .then((stored) => {
        if (stored === "off") setEnabled(false);
      })
      .catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    setEnabled((current) => {
      const next = !current;
      AsyncStorage.setItem(ENABLED_KEY, next ? "on" : "off").catch(() => undefined);
      return next;
    });
  }, []);

  const running = active && enabled && !reduceMotion;

  // Motor de ritmo.
  useEffect(() => {
    if (!running) {
      cancelAnimation(bounce);
      bounce.value = withTiming(0, { duration: 300 });
      return;
    }
    const beatMs = Math.round(60000 / hashTempo(seed));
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
      // Golpes fuertes tiran a azul, suaves a verde.
      colorIndex.value = withTiming(strong ? Math.random() * 0.35 : 0.65 + Math.random() * 0.35, { duration: beatMs * 0.6 });
    };
    hit();
    const timer = setInterval(hit, beatMs);
    return () => clearInterval(timer);
  }, [bounce, colorIndex, running, seed]);

  return (
    <Pressable
      onPress={toggle}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: enabled }}
      accessibilityLabel={enabled ? "Ecualizador encendido. Toca para apagarlo" : "Ecualizador apagado. Toca para encenderlo"}
      style={[styles.stage, bare && styles.stageBare, { width: size, height: size, borderRadius: bare ? size / 2 : 13 * (size / 48) }, !enabled && styles.stageOff]}
    >
      <SpectrumRing size={size} active={running} bounce={bounce} colorIndex={colorIndex} />
    </Pressable>
  );
}

export const RhythmBuddy = memo(RhythmBuddyBase);

const styles = StyleSheet.create({
  stage: { backgroundColor: "#05070D", alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: "#1B2433" },
  stageBare: { backgroundColor: "transparent", borderWidth: 0 },
  stageOff: { opacity: 0.35 },
});
