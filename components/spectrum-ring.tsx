import { memo, useEffect, useMemo } from "react";
import Animated, {
  interpolateColor,
  useAnimatedProps,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from "react-native-svg";

/**
 * Ecualizador circular estilo "audio spectrum" (azul y verde).
 *
 * Cada barra tiene su propio objetivo ALEATORIO que cambia varias veces por segundo
 * (a intervalos también aleatorios). En el hilo de UI cada barra sube rápido hacia su
 * objetivo y cae más despacio, como un analizador de espectro real; así nunca se repite
 * el mismo patrón. Los golpes fuertes del compás ("bajos") empujan la mitad de abajo;
 * arriba hay picos cortos y nerviosos ("altos"). El ritmo es simulado: ver rhythm-buddy.tsx.
 */

const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const BLUE = "#2F7BFF";
const GREEN = "#22E08A";
const COLORS = [BLUE, GREEN];

/** Degradado azul (arriba) → verde (abajo), simétrico a ambos lados del anillo. */
function blueGreen(index: number, total: number) {
  const position = Math.min(index, total - index) / (total / 2); // 0 arriba … 1 abajo
  const mix = (a: number, b: number) => Math.round(a + (b - a) * position);
  return `rgb(${mix(0x2f, 0x22)}, ${mix(0x7b, 0xe0)}, ${mix(0xff, 0x8a)})`;
}

type BarProps = {
  index: number;
  total: number;
  center: number;
  innerRadius: number;
  maxLength: number;
  strokeWidth: number;
  color: string;
  levels: SharedValue<number[]>;
  rotation: SharedValue<number>;
};

const Bar = memo(function Bar({ index, total, center, innerRadius, maxLength, strokeWidth, color, levels, rotation }: BarProps) {
  const animatedProps = useAnimatedProps(() => {
    const level = levels.value[index] ?? 0;
    const angle = (index / total) * Math.PI * 2 - Math.PI / 2 + rotation.value;
    const length = maxLength * (0.07 + Math.min(level, 1.2));
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      x1: center + cos * innerRadius,
      y1: center + sin * innerRadius,
      x2: center + cos * (innerRadius + length),
      y2: center + sin * (innerRadius + length),
    };
  });
  return <AnimatedLine animatedProps={animatedProps} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />;
});

/** Nuevo objetivo aleatorio para cada barra. `beat` = fuerza del golpe actual (0..1). */
function randomTargets(total: number, beat: number) {
  const raw: number[] = new Array(total);
  for (let index = 0; index < total; index += 1) {
    const position = Math.min(index, total - index) / (total / 2); // 0 arriba … 1 abajo
    const bass = position * position;
    // Muchas barras bajas/medias y de vez en cuando picos altos.
    let value = Math.pow(Math.random(), 2.3) * 0.8;
    value += bass * beat * (0.45 + Math.random() * 0.55);
    value += (1 - bass) * (Math.random() < 0.18 ? 0.35 + Math.random() * 0.5 : 0);
    if (Math.random() < 0.06) value = 0.85 + Math.random() * 0.35; // pico suelto
    if (Math.random() < 0.15) value *= 0.2; // hueco suelto
    raw[index] = value;
  }
  // Suaviza un poco con las vecinas para que parezcan "montañas" y no ruido puro.
  return raw.map((value, index) => {
    const prev = raw[(index - 1 + total) % total];
    const next = raw[(index + 1) % total];
    return value * 0.7 + (prev + next) * 0.15;
  });
}

function SpectrumRingBase({ size, active, bounce, colorIndex }: { size: number; active: boolean; bounce: SharedValue<number>; colorIndex: SharedValue<number> }) {
  const total = size >= 80 ? 64 : 36;
  const zeros = useMemo(() => new Array(total).fill(0), [total]);
  const targets = useSharedValue<number[]>(zeros);
  const levels = useSharedValue<number[]>(zeros);
  const rotation = useSharedValue(0);
  const energy = useSharedValue(0);

  // En el hilo de UI: cada barra sube rápido a su objetivo y cae despacio.
  const frame = useFrameCallback((info) => {
    "worklet";
    const dt = Math.min(info.timeSincePreviousFrame ?? 16, 50) / 16.67;
    const current = levels.value;
    const goal = targets.value;
    const next = new Array(current.length);
    let changed = false;
    for (let index = 0; index < current.length; index += 1) {
      const target = (goal[index] ?? 0) * energy.value;
      const value = current[index] ?? 0;
      const speed = target > value ? 0.28 : 0.055;
      const updated = value + (target - value) * Math.min(1, speed * dt);
      next[index] = updated;
      if (Math.abs(updated - value) > 0.0005) changed = true;
    }
    if (changed) levels.value = next;
    rotation.value += 0.001 * dt * energy.value;
  }, false);

  useEffect(() => {
    frame.setActive(true);
    return () => frame.setActive(false);
  }, [frame]);

  // En JS: objetivos nuevos a intervalos aleatorios (150–320 ms).
  useEffect(() => {
    energy.value = withTiming(active ? 1 : 0, { duration: active ? 300 : 600 });
    if (!active) {
      targets.value = zeros;
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      targets.value = randomTargets(total, bounce.value);
      timer = setTimeout(tick, 150 + Math.random() * 170);
    };
    tick();
    return () => clearTimeout(timer);
  }, [active, bounce, energy, targets, total, zeros]);

  const center = size / 2;
  const innerRadius = size * 0.27;
  const maxLength = size * 0.21;
  const strokeWidth = Math.max(1.2, size / (total * 0.9));
  const colors = useMemo(() => Array.from({ length: total }, (_, index) => blueGreen(index, total)), [total]);

  const coreProps = useAnimatedProps(() => ({
    fill: interpolateColor(colorIndex.value, [0, 1], COLORS),
    opacity: 0.06 + 0.3 * bounce.value * energy.value,
    r: innerRadius * (0.78 + 0.12 * bounce.value * energy.value),
  }));
  const ringProps = useAnimatedProps(() => ({
    stroke: interpolateColor(colorIndex.value, [0, 1], COLORS),
    opacity: 0.55 + 0.45 * energy.value,
  }));

  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="spectrumGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <AnimatedCircle cx={center} cy={center} animatedProps={coreProps} />
      <Circle cx={center} cy={center} r={innerRadius * 0.55} fill="url(#spectrumGlow)" opacity={0.25} />
      <AnimatedCircle cx={center} cy={center} r={innerRadius * 0.94} fill="none" strokeWidth={Math.max(0.8, size / 60)} strokeDasharray={`${size / 90} ${size / 45}`} animatedProps={ringProps} />
      {colors.map((color, index) => (
        <Bar
          key={index}
          index={index}
          total={total}
          center={center}
          innerRadius={innerRadius}
          maxLength={maxLength}
          strokeWidth={strokeWidth}
          color={color}
          levels={levels}
          rotation={rotation}
        />
      ))}
    </Svg>
  );
}

export const SpectrumRing = memo(SpectrumRingBase);
