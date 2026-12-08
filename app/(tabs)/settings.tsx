import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { formatClock, useMusic, type MediaKind } from "@/lib/music-library";
import { ACCENT_PALETTES, useAccentTheme, type AccentPalette, type AccentThemeName } from "@/lib/accent-theme";

export default function SettingsScreen() {
  const { theme, palette, setTheme } = useAccentTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const { folders, items, hiddenItems, toggleItemVisibility, toggleFolder, setFolderRule, pickFolder, scanDevice, importFiles, isScanning, lastScan, carMode, toggleCarMode, sleepTimerEndsAt, setSleepTimer } = useMusic();
  const [timerChoice, setTimerChoice] = useState(-1);
  const activeTimer = sleepTimerEndsAt ? timerChoice : 0;
  const hiddenMedia = items.filter((item) => hiddenItems.includes(item.id));


  return (
    <ScreenContainer className="px-5" containerClassName="bg-[#151B24]" style={{ backgroundColor: "#151B24" }}>
      <FlatList
        data={folders}
        keyExtractor={(item) => item.name}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>PERSONALIZA TU ESPACIO</Text>
                <Text style={styles.title}>Ajustes</Text>
              </View>
              <View style={styles.settingsBadge}><IconSymbol name={palette.icon} size={20} color="#10141B" /></View>
            </View>
            <View style={styles.statusCard}>
              <View style={styles.statusIcon}><IconSymbol name="checkmark.circle.fill" size={21} color="#10141B" /></View>
              <View style={styles.statusCopy}>
                <Text style={styles.statusTitle}>Biblioteca protegida</Text>
                <Text style={styles.statusText}>{lastScan}</Text>
              </View>
              <Pressable onPress={scanDevice} style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}>
                {isScanning ? <ActivityIndicator size="small" color={palette.primary} /> : <IconSymbol name="arrow.clockwise" size={17} color={palette.primary} />}
              </Pressable>
            </View>
            <View style={styles.themeCard}>
              <View style={styles.themeHeader}>
                <View><Text style={styles.sectionTitle}>Temas y estilos</Text><Text style={styles.sectionHint}>Cambia el ambiente sin reiniciar</Text></View>
                <IconSymbol name="paintbrush.fill" size={18} color={palette.primary} />
              </View>
              <Text style={styles.themeDescription}>Elige una identidad para los botones, estados activos y detalles de tu reproductor.</Text>
              <View style={styles.themeOptions}>
                {(Object.keys(ACCENT_PALETTES) as AccentThemeName[]).map((option) => {
                  const optionPalette = ACCENT_PALETTES[option];
                  const active = theme === option;
                  return <Pressable key={option} onPress={() => setTheme(option)} accessibilityLabel={`Elegir tema ${optionPalette.label}`} style={[styles.themeOption, { borderColor: active ? optionPalette.primary : optionPalette.deep, backgroundColor: active ? optionPalette.soft : "#1D2531" }, active && styles.themeOptionActive]}><View style={[styles.themePreview, { backgroundColor: optionPalette.deep }]}><View style={[styles.themePreviewDot, { backgroundColor: optionPalette.primary }]} /><IconSymbol name={optionPalette.icon} size={15} color={optionPalette.primary} /></View><Text style={[styles.themeOptionText, active && { color: optionPalette.primary }]}>{optionPalette.label}</Text><Text style={styles.themeOptionSubtitle}>{optionPalette.subtitle}</Text></Pressable>;
                })}
              </View>
            </View>
            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Carpetas y contenido</Text><Text style={styles.sectionHint}>Decide qué tipo de archivos reproducir</Text></View>
            <Text style={styles.helper}>Oculta una carpeta completa o deja solo sus videos, solo su música o ambos.</Text>
            <Pressable onPress={pickFolder} style={({ pressed }) => [styles.pickFolderCard, pressed && styles.pressed]}>
              <View style={styles.pickFolderIcon}><IconSymbol name="folder.badge.plus" size={19} color="#10141B" /></View>
              <View style={styles.pickFolderCopy}><Text style={styles.pickFolderTitle}>Seleccionar carpeta del dispositivo</Text><Text style={styles.pickFolderText}>Elige cualquier carpeta Android para ocultarla.</Text></View>
              <IconSymbol name="chevron.right" size={18} color={palette.primary} />
            </Pressable>
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.folderRow}>
            <View style={[styles.folderIcon, item.excluded && styles.folderIconActive]}><IconSymbol name="folder.fill" size={19} color={item.excluded ? "#10141B" : "#9AA6B6"} /></View>
            <View style={styles.folderCopy}><Text style={styles.folderName}>{item.name}</Text><Text style={styles.folderCount}>{item.count} archivos detectados{item.excluded ? " · todo oculto" : ""}</Text><View style={styles.kindControls}><KindToggle palette={palette} label="Audio" kind="audio" enabled={Boolean(item.rule?.audio) && !item.excluded} onPress={() => setFolderRule(item.name, "audio", !item.rule?.audio)} /><KindToggle palette={palette} label="Video" kind="video" enabled={Boolean(item.rule?.video) && !item.excluded} onPress={() => setFolderRule(item.name, "video", !item.rule?.video)} /></View></View>
            <Pressable onPress={() => toggleFolder(item.name)} style={[styles.switch, item.excluded && styles.switchActive]}>
              <View style={[styles.switchKnob, item.excluded && styles.switchKnobActive]} />
            </Pressable>
          </View>
        )}
        ListFooterComponent={
          <>
            {hiddenMedia.length > 0 ? <View style={styles.hiddenCard}><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Pistas ocultas</Text><Text style={styles.sectionHint}>Puedes recuperarlas cuando quieras</Text></View>{hiddenMedia.map((item) => <View key={item.id} style={styles.hiddenRow}><View style={styles.hiddenCopy}><Text style={styles.hiddenTitle} numberOfLines={1}>{item.title}</Text><Text style={styles.hiddenMeta}>{item.folder} · {item.kind === "video" ? "Video" : "Audio"}</Text></View><Pressable onPress={() => toggleItemVisibility(item.id)} style={styles.restoreButton}><Text style={styles.restoreText}>Mostrar</Text></Pressable></View>)}</View> : null}
            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Experiencia</Text></View>
            <View style={styles.preferenceCard}>
              <PreferenceRow palette={palette} icon="car.fill" title="Modo coche" description={carMode ? "Activo · lista simple, controles grandes y siguiente automático" : "Activa una lista simple y controles grandes para conducir"} value={carMode} onPress={toggleCarMode} />
              <View style={styles.divider} />
              <View style={styles.timerRow}>
                <View style={styles.infoIcon}><IconSymbol name="moon.fill" size={18} color={palette.primary} /></View>
                <View style={styles.preferenceCopy}><Text style={styles.preferenceTitle}>Temporizador de apagado</Text><Text style={styles.preferenceDescription}>{sleepTimerEndsAt ? `Se detiene a las ${formatClock(sleepTimerEndsAt)}` : "Apagado"}</Text></View>
                <View style={styles.timerPills}>{[0, 15, 30, 60].map((minutes) => <Pressable key={minutes} onPress={() => { setTimerChoice(minutes); setSleepTimer(minutes); }} style={[styles.timerPill, activeTimer === minutes && styles.timerPillActive]}><Text style={[styles.timerText, activeTimer === minutes && styles.timerTextActive]}>{minutes === 0 ? "Off" : minutes}</Text></Pressable>)}</View>
              </View>
            </View>
            <View style={styles.importCard}>
              <View style={styles.importIcon}><IconSymbol name="square.and.arrow.down" size={19} color="#10141B" /></View>
              <View style={styles.importCopy}><Text style={styles.importTitle}>Añadir archivos puntuales</Text><Text style={styles.importText}>Importa audio o video desde el selector del teléfono.</Text></View>
              <Pressable onPress={importFiles} style={styles.importButton}><Text style={styles.importButtonText}>Añadir</Text></Pressable>
            </View>
            <Text style={styles.version}>Nexo Music · v1.0 · Reproducción local</Text>
            <View style={{ height: 30 }} />
          </>
        }
      />
    </ScreenContainer>
  );
}

function PreferenceRow({ palette, icon, title, description, value, onPress }: { palette: AccentPalette; icon: any; title: string; description: string; value: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [helperStyles.infoRow, pressed && helperStyles.pressed]}>
      <View style={[helperStyles.infoIcon, { backgroundColor: palette.deep }]}><IconSymbol name={icon} size={18} color={palette.primary} /></View>
      <View style={helperStyles.preferenceCopy}><Text style={helperStyles.preferenceTitle}>{title}</Text><Text style={helperStyles.preferenceDescription}>{description}</Text></View>
      <View style={[helperStyles.switch, value && { backgroundColor: palette.primary }]}><View style={[helperStyles.switchKnob, value && helperStyles.switchKnobActive]} /></View>
    </Pressable>
  );
}

function KindToggle({ palette, label, kind, enabled, onPress }: { palette: AccentPalette; label: string; kind: MediaKind; enabled: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[helperStyles.kindToggle, enabled && { backgroundColor: palette.primary }]}><IconSymbol name={kind === "audio" ? "music.note" : "video.fill"} size={12} color={enabled ? "#10141B" : "#8490A3"} /><Text style={[helperStyles.kindToggleText, enabled && helperStyles.kindToggleTextActive]}>{label}</Text></Pressable>;
}

const helperStyles = createStyles(ACCENT_PALETTES.purple);

function createStyles(palette: AccentPalette) {
  return StyleSheet.create({
  content: { paddingTop: 18, paddingBottom: 24 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 },
  eyebrow: { color: "#8D9AAD", fontSize: 11, fontWeight: "800", letterSpacing: 2.2, marginBottom: 8 },
  title: { color: "#F2F5F7", fontSize: 30, lineHeight: 35, fontWeight: "800", letterSpacing: -0.8 },
  settingsBadge: { width: 42, height: 42, borderRadius: 14, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center" },
  statusCard: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: 18, backgroundColor: palette.soft, borderWidth: 1, borderColor: palette.deep, marginBottom: 27 },
  statusIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center", marginRight: 11 },
  statusCopy: { flex: 1 },
  statusTitle: { color: "#F2EBFF", fontSize: 13, fontWeight: "800", marginBottom: 4 },
  statusText: { color: "#B7A8CB", fontSize: 11 },
  refreshButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  themeCard: { backgroundColor: palette.soft, borderRadius: 18, borderWidth: 1, borderColor: palette.deep, padding: 13, marginBottom: 25 },
  themeHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 11 },
  themeDescription: { color: "#A6B1C0", fontSize: 10, lineHeight: 15, marginBottom: 12 },
  themeOptions: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  themeOption: { width: "31.8%", minHeight: 76, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 8 },
  themeOptionActive: { shadowColor: "#000000", shadowOpacity: 0.18, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  themePreview: { width: 31, height: 25, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 5, overflow: "hidden" },
  themePreviewDot: { position: "absolute", width: 8, height: 8, borderRadius: 4, top: 4, right: 4 },
  themeOptionText: { color: "#EAF0F2", fontSize: 9, fontWeight: "900", textAlign: "center" },
  themeOptionSubtitle: { color: "#7F8DA0", fontSize: 7, marginTop: 3, textAlign: "center" },
  sectionHeading: { marginBottom: 9 },
  sectionTitle: { color: "#F2F5F7", fontSize: 17, fontWeight: "800" },
  sectionHint: { color: "#748196", fontSize: 10, marginTop: 4 },
  helper: { color: "#8795A8", fontSize: 12, lineHeight: 18, marginBottom: 13 },
  pickFolderCard: { flexDirection: "row", alignItems: "center", padding: 13, borderRadius: 18, backgroundColor: palette.soft, borderWidth: 1, borderColor: palette.deep, marginBottom: 25 },
  pickFolderIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center", marginRight: 10 },
  pickFolderCopy: { flex: 1 },
  pickFolderTitle: { color: "#F2EBFF", fontSize: 12, fontWeight: "800", marginBottom: 4 },
  pickFolderText: { color: "#B7A8CB", fontSize: 10 },
  folderRow: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: 16, backgroundColor: "#1D2531", marginBottom: 7 },
  folderIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#2A3444", alignItems: "center", justifyContent: "center", marginRight: 11 },
  folderIconActive: { backgroundColor: palette.primary },
  folderCopy: { flex: 1 },
  folderName: { color: "#EAF0F2", fontSize: 13, fontWeight: "800", marginBottom: 4 },
  folderCount: { color: "#7F8DA0", fontSize: 10 },
  kindControls: { flexDirection: "row", gap: 6, marginTop: 8 },
  kindToggle: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 5, backgroundColor: "#2A3444" },
  kindToggleActive: { backgroundColor: palette.primary },
  kindToggleText: { color: "#8490A3", fontSize: 9, fontWeight: "800" },
  kindToggleTextActive: { color: "#10141B" },
  switch: { width: 42, height: 25, borderRadius: 14, padding: 3, backgroundColor: "#3A4657", justifyContent: "center" },
  switchActive: { backgroundColor: palette.primary },
  switchKnob: { width: 19, height: 19, borderRadius: 10, backgroundColor: "#E6EBF0" },
  switchKnobActive: { alignSelf: "flex-end", backgroundColor: "#10141B" },
  preferenceCard: { backgroundColor: "#1D2531", borderRadius: 18, paddingHorizontal: 13, marginBottom: 16 },
  infoRow: { flexDirection: "row", alignItems: "center", minHeight: 63 },
  infoIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: palette.deep, alignItems: "center", justifyContent: "center", marginRight: 11 },
  preferenceCopy: { flex: 1 },
  preferenceTitle: { color: "#EAF0F2", fontSize: 12, fontWeight: "800", marginBottom: 4 },
  preferenceDescription: { color: "#7F8DA0", fontSize: 10 },
  divider: { height: 1, backgroundColor: "#2A3444" },
  timerRow: { flexDirection: "row", alignItems: "center", minHeight: 70 },
  timerPills: { flexDirection: "row", gap: 4 },
  timerPill: { minWidth: 26, height: 25, borderRadius: 8, backgroundColor: "#344052", alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  timerPillActive: { backgroundColor: palette.primary },
  timerText: { color: "#9AA6B6", fontSize: 9, fontWeight: "800" },
  timerTextActive: { color: "#10141B" },
  hiddenCard: { marginBottom: 20 },
  hiddenRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#1D2531", borderRadius: 14, padding: 11, marginBottom: 7 },
  hiddenCopy: { flex: 1, minWidth: 0 },
  hiddenTitle: { color: "#EAF0F2", fontSize: 12, fontWeight: "800" },
  hiddenMeta: { color: "#7F8DA0", fontSize: 10, marginTop: 4 },
  restoreButton: { backgroundColor: palette.primary, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  restoreText: { color: "#10141B", fontSize: 10, fontWeight: "800" },
  importCard: { flexDirection: "row", alignItems: "center", padding: 13, borderRadius: 18, backgroundColor: "#202938", marginBottom: 18 },
  importIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center", marginRight: 10 },
  importCopy: { flex: 1 },
  importTitle: { color: "#EDF2F4", fontSize: 12, fontWeight: "800", marginBottom: 4 },
  importText: { color: "#8795A8", fontSize: 10, lineHeight: 14 },
  importButton: { borderRadius: 10, backgroundColor: "#354254", paddingHorizontal: 11, paddingVertical: 9 },
  importButtonText: { color: palette.primary, fontSize: 11, fontWeight: "800" },
  version: { color: "#556274", fontSize: 10, textAlign: "center", marginTop: 2 },
  pressed: { opacity: 0.7 },
  });
}
