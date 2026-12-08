import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Animated, FlatList, Modal, PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { PlayingIndicator } from "@/components/playing-indicator";
import { useMusic } from "@/lib/music-library";
import { useAccentTheme } from "@/lib/accent-theme";

function PlaylistOrderRow({ item, index, total, onMove, onRemove }: { item: { id: string; title: string; artist: string; kind: "audio" | "video" }; index: number; total: number; onMove: (direction: -1 | 1) => void; onRemove: () => void }) {
  const { palette } = useAccentTheme();
  const translateY = useRef(new Animated.Value(0)).current;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
    onPanResponderMove: (_, gesture) => translateY.setValue(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      const direction = gesture.dy < -28 ? -1 : gesture.dy > 28 ? 1 : 0;
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      if (direction) onMove(direction);
    },
    onPanResponderTerminate: () => Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start(),
  }), [onMove, translateY]);

  return (
    <Animated.View style={[styles.orderRow, { transform: [{ translateY }] }]}>
      <View style={[styles.orderNumber, { backgroundColor: palette.deep }]}><Text style={[styles.orderNumberText, { color: palette.primary }]}>{index + 1}</Text></View>
      <View style={styles.orderCopy}><Text style={styles.orderTitle} numberOfLines={1}>{item.title}</Text><Text style={styles.orderMeta}>{item.artist} · {item.kind === "video" ? "Video" : "Audio"}</Text></View>
      <View style={styles.orderActions}>
        <View {...responder.panHandlers} accessibilityLabel={`Arrastrar ${item.title} para cambiar su posición`} style={styles.dragHandle}><Text style={[styles.dragHandleText, { color: palette.primary }]}>☷</Text></View>
        <Pressable disabled={index === 0} onPress={() => onMove(-1)} hitSlop={6} style={({ pressed }) => [styles.orderArrow, index === 0 && styles.disabled, pressed && styles.pressed]}><Text style={styles.orderArrowText}>↑</Text></Pressable>
        <Pressable disabled={index === total - 1} onPress={() => onMove(1)} hitSlop={6} style={({ pressed }) => [styles.orderArrow, index === total - 1 && styles.disabled, pressed && styles.pressed]}><Text style={styles.orderArrowText}>↓</Text></Pressable>
        <Pressable onPress={onRemove} hitSlop={6} style={({ pressed }) => [styles.orderRemove, pressed && styles.pressed]}><Text style={styles.orderRemoveText}>×</Text></Pressable>
      </View>
    </Animated.View>
  );
}

export default function FavoritesScreen() {
  const { palette } = useAccentTheme();
  const { items, favorites, history, currentPlayingId, toggleFavorite, moveFavoriteItem, playlists, createPlaylist, deletePlaylist, togglePlaylistItem, movePlaylistItem } = useMusic();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistName, setPlaylistName] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const favoriteItems = useMemo(() => favorites.map((id) => items.find((item) => item.id === id)).filter(Boolean) as (typeof items)[number][], [items, favorites]);
  const recentItems = useMemo(() => history.map((id) => items.find((item) => item.id === id)).filter(Boolean), [history, items]);
  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId);
  const playlistItems = useMemo(() => selectedPlaylist?.itemIds.map((id) => items.find((item) => item.id === id)).filter(Boolean) as (typeof favoriteItems)[number][] ?? [], [items, selectedPlaylist]);
  const orderItems = selectedPlaylist ? playlistItems : favoriteItems;
  const playSource = useMemo(() => {
    return selectedPlaylist ? playlistItems : favoriteItems;
  }, [favoriteItems, playlistItems, selectedPlaylist]);

  const playFromFavorites = (item: (typeof favoriteItems)[number]) => {
    router.push({ pathname: "/", params: { play: item.id } });
  };

  const playAllFavorites = (random: boolean) => {
    if (!playSource.length) return;
    const ordered = random ? [...playSource].sort(() => Math.random() - 0.5) : playSource;
    router.push({ pathname: "/", params: { play: ordered[0].id, queue: ordered.map((item) => item.id).join(","), shuffle: random ? "1" : "0" } });
  };

  const submitPlaylist = () => {
    const id = createPlaylist(playlistName);
    if (id) {
      setSelectedPlaylistId(id);
      setPlaylistName("");
      setShowCreate(false);
    }
  };

  return (
    <ScreenContainer className="px-5" containerClassName="bg-[#151B24]" style={{ backgroundColor: "#151B24" }}>
      <FlatList
        data={favoriteItems}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View><Text style={styles.eyebrow}>TU COLECCIÓN</Text><Text style={styles.title}>Favoritos</Text></View>
              <Pressable onPress={() => setShowCreate(true)} style={[styles.createButton, { backgroundColor: palette.primary }]}><IconSymbol name="plus" size={18} color="#10141B" /><Text style={styles.createText}>Lista</Text></Pressable>
            </View>
            <View style={styles.hero}><View style={styles.heroIcon}><IconSymbol name="heart.fill" size={22} color="#10141B" /></View><View style={styles.heroCopy}><Text style={styles.heroTitle}>Tu selección, sin distracciones.</Text><Text style={styles.heroSub}>Guarda pistas y crea listas para cada momento.</Text></View></View>
            <View style={styles.quickActions}>
              <Pressable onPress={() => playAllFavorites(false)} disabled={!playSource.length} style={({ pressed }) => [styles.playAllButton, { backgroundColor: palette.primary }, !playSource.length && styles.disabled, pressed && styles.pressed]}><IconSymbol name="play.fill" size={16} color="#10141B" /><Text style={styles.playAllText}>{selectedPlaylist ? "Reproducir lista" : "Reproducir todo"}</Text></Pressable>
              <Pressable onPress={() => playAllFavorites(true)} disabled={!playSource.length} style={({ pressed }) => [styles.shuffleButton, !playSource.length && styles.disabled, pressed && styles.pressed]}><IconSymbol name="shuffle" size={16} color={palette.primary} /><Text style={[styles.shuffleText, { color: palette.primary }]}>Aleatorio</Text></Pressable>
            </View>
            <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Mis playlists</Text><Text style={styles.sectionHint}>{playlists.length} listas</Text></View>
            <FlatList horizontal data={playlists} keyExtractor={(playlist) => playlist.id} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.playlistList} ListEmptyComponent={<Text style={styles.emptyPlaylist}>Crea tu primera lista con “+ Lista”.</Text>} renderItem={({ item: playlist }) => <Pressable onPress={() => setSelectedPlaylistId(selectedPlaylistId === playlist.id ? null : playlist.id)} style={[styles.playlistCard, selectedPlaylistId === playlist.id && { borderColor: palette.primary, backgroundColor: palette.soft }]}><View style={[styles.playlistIcon, { backgroundColor: palette.primary }]}><IconSymbol name="music.note.list" size={18} color="#10141B" /></View><Text style={styles.playlistName} numberOfLines={1}>{playlist.name}</Text><Text style={styles.playlistCount}>{playlist.itemIds.length} pistas</Text></Pressable>} />
            {selectedPlaylist ? <View style={[styles.manageCard, { backgroundColor: palette.soft, borderColor: palette.deep }]}><View style={styles.manageHeader}><View><Text style={styles.manageTitle}>{selectedPlaylist.name}</Text><Text style={styles.manageSub}>Toca “Añadir” para incluir favoritos</Text></View><Pressable onPress={() => { deletePlaylist(selectedPlaylist.id); setSelectedPlaylistId(null); }}><Text style={styles.deleteText}>Eliminar</Text></Pressable></View></View> : null}
            {orderItems.length ? <View style={styles.orderCard}><View style={styles.orderHeader}><View><Text style={styles.sectionTitle}>{selectedPlaylist ? "Orden de la playlist" : "Orden de Favoritos"}</Text><Text style={styles.sectionHint}>Arrastra ☷ o usa las flechas</Text></View><Text style={[styles.orderCount, { color: palette.primary }]}>{orderItems.length} pistas</Text></View>{orderItems.map((item, index) => <PlaylistOrderRow key={item.id} item={item} index={index} total={orderItems.length} onMove={(direction) => selectedPlaylist ? movePlaylistItem(selectedPlaylist.id, item.id, direction) : moveFavoriteItem(item.id, direction)} onRemove={selectedPlaylist ? () => togglePlaylistItem(selectedPlaylist.id, item.id) : () => toggleFavorite(item.id)} />)}</View> : null}
            <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{selectedPlaylist ? "Añadir a esta lista" : "Marcados para escuchar"}</Text><Pressable onPress={() => router.push("/")}><Text style={[styles.link, { color: palette.primary }]}>Ver biblioteca</Text></Pressable></View>
          </>
        }
        renderItem={({ item }) => item ? (
          <View style={styles.row}>
            <Pressable accessibilityLabel={`Reproducir ${item.title}`} onPress={() => playFromFavorites(item)} style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
              <View style={[styles.art, { backgroundColor: item.accent }]}>{currentPlayingId === item.id && item.kind === "audio" ? <PlayingIndicator color="#10141B" /> : <IconSymbol name={item.kind === "video" ? "video.fill" : "music.note"} size={18} color="#10141B" />}</View>
              <View style={styles.rowCopy}><Text style={[styles.rowTitle, currentPlayingId === item.id && { color: palette.primary }]} numberOfLines={1}>{item.title}</Text><Text style={styles.rowSub}>{item.artist} · {item.folder}</Text></View>
              <IconSymbol name="play.fill" size={16} color={palette.primary} />
            </Pressable>
            {selectedPlaylist ? <Pressable onPress={() => togglePlaylistItem(selectedPlaylist.id, item.id)} style={[styles.addButton, selectedPlaylist.itemIds.includes(item.id) && { backgroundColor: palette.primary }]}><Text style={[styles.addText, selectedPlaylist.itemIds.includes(item.id) && styles.addTextActive]}>{selectedPlaylist.itemIds.includes(item.id) ? "Añadida" : "Añadir"}</Text></Pressable> : null}
            <Pressable onPress={() => toggleFavorite(item.id)} hitSlop={10} style={styles.removeButton}><IconSymbol name="heart.fill" size={18} color="#FB7185" /></Pressable>
          </View>
        ) : null}
        ListEmptyComponent={<Text style={styles.empty}>Todavía no tienes favoritos. Toca el corazón en cualquier pista.</Text>}
        ListFooterComponent={<><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Reproducido recientemente</Text></View><View style={styles.historyCard}>{recentItems.length ? recentItems.map((item) => item ? <View key={item.id} style={styles.historyRow}><IconSymbol name="clock.fill" size={16} color="#8D9AAD" /><Text style={styles.historyText} numberOfLines={1}>{item.title}</Text><Text style={styles.historyFolder}>{item.folder}</Text></View> : null) : <Text style={styles.emptyHistory}>Tu historial aparecerá al reproducir algo.</Text>}</View><View style={{ height: 30 }} /></>}
      />
      <Modal visible={showCreate} transparent animationType="fade" onRequestClose={() => setShowCreate(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={styles.modalTitle}>Nueva playlist</Text><Text style={styles.modalSub}>Ponle un nombre y añade tus favoritos.</Text><TextInput autoFocus value={playlistName} onChangeText={setPlaylistName} placeholder="Ej. Viaje, Gym, Relax" placeholderTextColor="#748196" style={styles.modalInput} onSubmitEditing={submitPlaylist} returnKeyType="done" /><View style={styles.modalActions}><Pressable onPress={() => setShowCreate(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable onPress={submitPlaylist} style={[styles.confirmButton, { backgroundColor: palette.primary }]}><Text style={styles.confirmText}>Crear lista</Text></Pressable></View></View></View></Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 18, paddingBottom: 24 }, header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 }, eyebrow: { color: "#8D9AAD", fontSize: 11, fontWeight: "800", letterSpacing: 2.3, marginBottom: 8 }, title: { color: "#F2F5F7", fontSize: 30, lineHeight: 35, fontWeight: "800" }, createButton: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, backgroundColor: "#BFA7FF", paddingHorizontal: 12, paddingVertical: 10 }, createText: { color: "#10141B", fontSize: 11, fontWeight: "900" }, hero: { flexDirection: "row", alignItems: "center", padding: 18, borderRadius: 21, backgroundColor: "#202938", marginBottom: 17 }, heroIcon: { width: 47, height: 47, borderRadius: 16, backgroundColor: "#FB7185", alignItems: "center", justifyContent: "center", marginRight: 13 }, heroCopy: { flex: 1 }, heroTitle: { color: "#F1F5F7", fontSize: 15, fontWeight: "800", marginBottom: 5 }, heroSub: { color: "#A2AFBF", fontSize: 11, lineHeight: 17 }, quickActions: { flexDirection: "row", gap: 8, marginBottom: 24 }, playAllButton: { flex: 1, height: 43, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 }, playAllText: { color: "#10141B", fontSize: 11, fontWeight: "900" }, shuffleButton: { height: 43, borderRadius: 12, borderWidth: 1, borderColor: "#344052", paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }, shuffleText: { fontSize: 11, fontWeight: "900" }, disabled: { opacity: 0.45 }, sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 13 }, sectionTitle: { color: "#F2F5F7", fontSize: 17, fontWeight: "800" }, sectionHint: { color: "#748196", fontSize: 10 }, link: { color: "#BFA7FF", fontSize: 11, fontWeight: "800" }, playlistList: { gap: 9, paddingBottom: 17 }, playlistCard: { width: 128, minHeight: 104, borderRadius: 16, padding: 11, backgroundColor: "#1D2531", borderWidth: 1, borderColor: "#2A3444" }, playlistCardActive: { borderColor: "#BFA7FF", backgroundColor: "#2D2540" }, playlistIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: "#BFA7FF", alignItems: "center", justifyContent: "center", marginBottom: 9 }, playlistName: { color: "#EAF0F2", fontSize: 12, fontWeight: "800" }, playlistCount: { color: "#7F8DA0", fontSize: 10, marginTop: 4 }, emptyPlaylist: { color: "#7F8DA0", fontSize: 11, paddingVertical: 14 }, manageCard: { backgroundColor: "#2D2540", borderRadius: 15, padding: 13, marginBottom: 19, borderWidth: 1, borderColor: "#55416F" }, manageHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, manageTitle: { color: "#F2EBFF", fontSize: 13, fontWeight: "800" }, manageSub: { color: "#B7A8CB", fontSize: 10, marginTop: 4 }, deleteText: { color: "#FB7185", fontSize: 10, fontWeight: "800" }, orderCard: { backgroundColor: "#18212D", borderRadius: 16, padding: 12, marginBottom: 20, borderWidth: 1, borderColor: "#2D3A4B" }, orderHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 9 }, orderCount: { fontSize: 10, fontWeight: "900" }, orderRow: { minHeight: 57, borderRadius: 12, backgroundColor: "#202B39", flexDirection: "row", alignItems: "center", paddingHorizontal: 8, marginBottom: 6 }, orderNumber: { width: 25, height: 25, borderRadius: 8, alignItems: "center", justifyContent: "center", marginRight: 8 }, orderNumberText: { fontSize: 11, fontWeight: "900" }, orderCopy: { flex: 1, minWidth: 0 }, orderTitle: { color: "#EAF0F2", fontSize: 11, fontWeight: "800" }, orderMeta: { color: "#7F8DA0", fontSize: 9, marginTop: 3 }, orderActions: { flexDirection: "row", alignItems: "center", gap: 3, marginLeft: 6 }, dragHandle: { width: 28, height: 31, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#2B3848" }, dragHandleText: { fontSize: 18, lineHeight: 18, fontWeight: "900" }, orderArrow: { width: 25, height: 31, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#2B3848" }, orderArrowText: { color: "#C8D1DC", fontSize: 15, fontWeight: "900" }, orderRemove: { width: 24, height: 31, alignItems: "center", justifyContent: "center" }, orderRemoveText: { color: "#FB7185", fontSize: 20, lineHeight: 20 }, emptyOrder: { color: "#7F8DA0", fontSize: 11, paddingVertical: 10 }, row: { flexDirection: "row", alignItems: "center", padding: 10, minHeight: 69, borderRadius: 16, backgroundColor: "#1D2531", marginBottom: 7 }, rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }, art: { width: 47, height: 47, borderRadius: 14, alignItems: "center", justifyContent: "center", marginRight: 11 }, rowCopy: { flex: 1, minWidth: 0 }, rowTitle: { color: "#EAF0F2", fontSize: 13, fontWeight: "800", marginBottom: 4 }, rowSub: { color: "#7F8DA0", fontSize: 11 }, pressed: { opacity: 0.7 }, removeButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center" }, addButton: { borderRadius: 9, paddingHorizontal: 8, paddingVertical: 7, backgroundColor: "#344052", marginRight: 5 }, addButtonActive: { backgroundColor: "#BFA7FF" }, addText: { color: "#C8D1DC", fontSize: 9, fontWeight: "800" }, addTextActive: { color: "#10141B" }, empty: { color: "#8795A8", fontSize: 13, lineHeight: 19, textAlign: "center", padding: 22, borderRadius: 16, backgroundColor: "#1D2531", marginBottom: 26 }, historyCard: { padding: 13, borderRadius: 17, backgroundColor: "#1D2531", marginBottom: 18 }, historyRow: { flexDirection: "row", alignItems: "center", paddingVertical: 9, gap: 9 }, historyText: { flex: 1, color: "#DCE3E8", fontSize: 12, fontWeight: "700" }, historyFolder: { color: "#748196", fontSize: 10 }, emptyHistory: { color: "#7F8DA0", fontSize: 12, paddingVertical: 5 }, modalBackdrop: { flex: 1, backgroundColor: "rgba(8,12,18,0.76)", alignItems: "center", justifyContent: "center", padding: 22 }, modalCard: { width: "100%", borderRadius: 22, padding: 20, backgroundColor: "#202938", borderWidth: 1, borderColor: "#3C4A5D" }, modalTitle: { color: "#F2F5F7", fontSize: 19, fontWeight: "900" }, modalSub: { color: "#91A0B2", fontSize: 11, marginTop: 6, marginBottom: 16 }, modalInput: { height: 46, borderRadius: 12, backgroundColor: "#151B24", borderWidth: 1, borderColor: "#344052", color: "#F2F5F7", paddingHorizontal: 12, fontSize: 13 }, modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 9, marginTop: 16 }, cancelButton: { paddingHorizontal: 12, paddingVertical: 10 }, cancelText: { color: "#A2AFBF", fontSize: 11, fontWeight: "800" }, confirmButton: { borderRadius: 10, backgroundColor: "#BFA7FF", paddingHorizontal: 12, paddingVertical: 10 }, confirmText: { color: "#10141B", fontSize: 11, fontWeight: "900" },
});
