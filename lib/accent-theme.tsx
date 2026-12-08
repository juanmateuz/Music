import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type AccentThemeName = "purple" | "blue" | "mono" | "sunset" | "forest" | "neon";
export type AccentThemeIcon = "sparkles" | "drop.fill" | "circle.lefthalf.filled" | "sun.max.fill" | "leaf.fill" | "bolt.fill";

export type AccentPalette = {
  name: AccentThemeName;
  label: string;
  subtitle: string;
  icon: AccentThemeIcon;
  primary: string;
  deep: string;
  soft: string;
  contrast: string;
};

export const ACCENT_PALETTES: Record<AccentThemeName, AccentPalette> = {
  purple: { name: "purple", label: "Morado", subtitle: "Calma nocturna", icon: "sparkles", primary: "#BFA7FF", deep: "#3F315A", soft: "#2D2540", contrast: "#10141B" },
  blue: { name: "blue", label: "Azul", subtitle: "Pulso oceánico", icon: "drop.fill", primary: "#72C7FF", deep: "#204A68", soft: "#1D3347", contrast: "#07131D" },
  mono: { name: "mono", label: "Monocromo", subtitle: "Minimalismo limpio", icon: "circle.lefthalf.filled", primary: "#F2F5F7", deep: "#475569", soft: "#2B3444", contrast: "#10141B" },
  sunset: { name: "sunset", label: "Atardecer", subtitle: "Cálido y relajado", icon: "sun.max.fill", primary: "#FFB36B", deep: "#6A3B2A", soft: "#3E2A25", contrast: "#1B1010" },
  forest: { name: "forest", label: "Bosque", subtitle: "Natural y fresco", icon: "leaf.fill", primary: "#9FE870", deep: "#2F5A3A", soft: "#253A30", contrast: "#0B1710" },
  neon: { name: "neon", label: "Neón", subtitle: "Energía nocturna", icon: "bolt.fill", primary: "#FF5CCB", deep: "#6C1F5F", soft: "#3B1D3B", contrast: "#180A18" },
};

const STORAGE_KEY = "nexo-music/accent-theme";

type AccentThemeContextValue = {
  theme: AccentThemeName;
  palette: AccentPalette;
  coverAccent: string | null;
  setTheme: (theme: AccentThemeName) => void;
  setCoverAccent: (accent: string | null) => void;
};

const AccentThemeContext = createContext<AccentThemeContextValue | null>(null);

export function AccentThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AccentThemeName>("purple");
  const [coverAccent, setCoverAccent] = useState<string | null>(null);
  const basePalette = ACCENT_PALETTES[theme];
  const palette = useMemo(() => coverAccent ? { ...basePalette, primary: coverAccent } : basePalette, [basePalette, coverAccent]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === "purple" || stored === "blue" || stored === "mono" || stored === "sunset" || stored === "forest" || stored === "neon") setThemeState(stored);
    }).catch(() => undefined);
  }, []);

  const setTheme = useCallback((nextTheme: AccentThemeName) => {
    setThemeState(nextTheme);
    setCoverAccent(null);
    AsyncStorage.setItem(STORAGE_KEY, nextTheme).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ theme, palette, coverAccent, setTheme, setCoverAccent }), [coverAccent, palette, setTheme]);
  return <AccentThemeContext.Provider value={value}>{children}</AccentThemeContext.Provider>;
}

export function useAccentTheme(): AccentThemeContextValue {
  const context = useContext(AccentThemeContext);
  if (!context) throw new Error("useAccentTheme must be used within AccentThemeProvider");
  return context;
}
