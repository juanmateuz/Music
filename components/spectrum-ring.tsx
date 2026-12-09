import { memo, useEffect, useMemo } from "react";
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from "react-native-svg";

/**
 * Ecualizador circular estilo "audio spectrum": barras de colores alrededor de un anillo.
 * Todo se calcula en el hilo de UI (Reanimated), así que no carga el hilo de JavaScript.
 *
 * El movimiento es simulado (ver rhythm-buddy.tsx): los golpes fuertes ("bajos") empujan
 * las barras de la parte de abajo, y las de arriba vibran rápido como los "altos".
 */

const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Solo azul y verde.
const BLUE = "#2F7BFF";
const GREEN = "#22E08A";
const COLORS = [BLUE, GREEN];

/** Degradado azul (arriba) → verde (abajo), simétrico a ambos lados del anillo. */
function blueGreen(index: number, total: number) {
  const position = Math.min(index, total - index) / (total / 2); // 0 arriba … 1 abajo
  const mix = (a: number, b: number) => Math.round(a + (b - a) * position);
  // #2F7BFF → #22E08A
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
  time: SharedValue<number>;
  bounce: SharedValue<number>;
  energy: SharedValue<number>;
};

const Bar = memo(function Bar({ index, total, center, innerRadius, maxLength, strokeWidth, color, time, bounce, energy }: BarProps) {
  const animatedProps = useAnimatedProps(() => {
    const t = time.value;
    const angle = (index / total) * Math.PI * 2 - Math.PI / 2 + t * 0.12;
    // 0 arriba … 1 abajo (espejo izquierda/derecha): abajo = bajos, arriba = altos.
    const position = Math.min(index, total - index) / (total / 2);
    const bassWeight = position * position;
    const wave = 0.5 + 0.5 * Math.sin(t * 5.3 + index * 1.7) * Math.sin(t * 2.9 + index * 0.83);
    const treble = Math.abs(Math.sin(t * 13.7 + index * 2.31)) * (1 - bassWeight);
    const level = energy.value * (0.18 + 0.4 * wave + 0.35 * treble + 0.95 * bassWeight * bounce.value);
    const length = maxLength * (0.08 + Math.min(level, 1.15));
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

function SpectrumRingBase({ size, active, bounce, colorIndex }: { size: number; active: boolean; bounce: SharedValue<number>; colorIndex: SharedValue<number> }) {
  const time = useSharedValue(0);
  const energy = useSharedValue(0);

  useEffect(() => {
    if (active) {
      energy.value = withTiming(1, { duration: 400 });
      time.value = withRepeat(withTiming(time.value + 1000, { duration: 1000 * 1000, easing: Easing.linear }), -1, false);
    } else {
      energy.value = withTiming(0, { duration: 500 });
      cancelAnimation(time);
    }
    return () => cancelAnimation(time);
  }, [active, energy, time]);

  const total = size >= 80 ? 64 : 36;
  const center = size / 2;
  const innerRadius = size * 0.27;
  const maxLength = size * 0.2;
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
          time={time}
          bounce={bounce}
          energy={energy}
        />
      ))}
    </Svg>
  );
}

export const SpectrumRing = memo(SpectrumRingBase);
