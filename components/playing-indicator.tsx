import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

export function PlayingIndicator({ color }: { color: string }) {
  const bars = useRef([0, 1, 2].map(() => new Animated.Value(0.35))).current;

  useEffect(() => {
    const animations = bars.map((bar, index) => Animated.loop(
      Animated.sequence([
        Animated.delay(index * 110),
        Animated.timing(bar, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(bar, { toValue: 0.35, duration: 280, useNativeDriver: true }),
      ]),
    ));
    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop());
  }, [bars]);

  return (
    <View accessibilityLabel="Reproduciendo ahora" style={styles.container}>
      {bars.map((bar, index) => (
        <Animated.View key={index} style={[styles.bar, { backgroundColor: color, transform: [{ scaleY: bar }] }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: 25, height: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3 },
  bar: { width: 4, height: 19, borderRadius: 3 },
});
