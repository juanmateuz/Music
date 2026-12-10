// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolWeight, SymbolViewProps } from "expo-symbols";
import { ComponentProps } from "react";
import { OpaqueColorValue, type StyleProp, type TextStyle } from "react-native";

type IconMapping = Record<SymbolViewProps["name"], ComponentProps<typeof MaterialIcons>["name"]>;
type IconSymbolName = keyof typeof MAPPING;

const MAPPING = {
  "house.fill": "home",
  "paperplane.fill": "send",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.right": "chevron-right",
  "music.note": "music-note",
  magnifyingglass: "search",
  "heart.fill": "favorite",
  heart: "favorite-border",
  "gearshape.fill": "settings",
  "folder.fill": "folder",
  "folder.badge.plus": "create-new-folder",
  "eye.slash": "visibility-off",
  eye: "visibility",
  "play.fill": "play-arrow",
  "pause.fill": "pause",
  "backward.end.fill": "skip-previous",
  "checkmark": "check",
  "chevron.down": "keyboard-arrow-down",
  "repeat.1": "repeat-one",
  "checkmark.circle": "check-circle-outline",
  "forward.end.fill": "skip-next",
  "speaker.wave.2.fill": "volume-up",
  "speaker.slash.fill": "volume-off",
  "arrow.up.left.and.arrow.down.right": "fullscreen",
  "video.fill": "videocam",
  "arrow.clockwise": "refresh",
  plus: "add",
  "car.fill": "directions-car",
  "moon.fill": "bedtime",
  "clock.fill": "schedule",
  "checkmark.circle.fill": "check-circle",
  "list.bullet": "view-list",
  "music.note.list": "queue-music",
  "slider.horizontal.3": "tune",
  "square.and.arrow.down": "file-download",
  shuffle: "shuffle",
  repeat: "repeat",
  ellipsis: "more-horiz",
  xmark: "close",
  "trash.fill": "delete",
  "paintbrush.fill": "brush",
  sparkles: "auto-awesome",
  "drop.fill": "water-drop",
  "circle.lefthalf.filled": "contrast",
  "sun.max.fill": "wb-sunny",
  "leaf.fill": "eco",
  "bolt.fill": "bolt",
} as IconMapping;

export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}
