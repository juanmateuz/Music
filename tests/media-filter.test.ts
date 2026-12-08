import { describe, expect, it } from "vitest";

import { isUnwantedMedia } from "../lib/media-filter";

const base = "file:///storage/emulated/0";

describe("isUnwantedMedia", () => {
  it("descarta archivos de código .ts que Android marca como video", () => {
    expect(isUnwantedMedia({ uri: `${base}/Download/nexo-music/lib/_core/theme.ts`, kind: "video", duration: 0 })).toBe(true);
  });

  it("descarta tonos, notificaciones, alarmas y carpetas de apps", () => {
    expect(isUnwantedMedia({ uri: `${base}/Notifications/ding.ogg`, kind: "audio", duration: 120 })).toBe(true);
    expect(isUnwantedMedia({ uri: `${base}/Ringtones/tono.mp3`, kind: "audio", duration: 40 })).toBe(true);
    expect(isUnwantedMedia({ uri: `${base}/Alarms/alarma.mp3`, kind: "audio", duration: 60 })).toBe(true);
    expect(isUnwantedMedia({ uri: `${base}/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp%20Voice%20Notes/PTT.opus`, kind: "audio", duration: 90 })).toBe(true);
    expect(isUnwantedMedia({ uri: `${base}/Recordings/Voice%20Recorder/nota.m4a`, kind: "audio", duration: 300 })).toBe(true);
    expect(isUnwantedMedia({ uri: `${base}/Music/.cache/x.mp3`, kind: "audio", duration: 200 })).toBe(true);
  });

  it("descarta audios muy cortos", () => {
    expect(isUnwantedMedia({ uri: `${base}/Music/efecto.mp3`, kind: "audio", duration: 4 })).toBe(true);
  });

  it("conserva música y videos normales", () => {
    expect(isUnwantedMedia({ uri: `${base}/Music/Artista/cancion.mp3`, kind: "audio", duration: 215 })).toBe(false);
    expect(isUnwantedMedia({ uri: `${base}/Download/concierto.mp4`, kind: "video", duration: 3600 })).toBe(false);
    expect(isUnwantedMedia({ uri: `${base}/Movies/Peli%20(2024).mkv`, kind: "video", duration: 5400 })).toBe(false);
    expect(isUnwantedMedia({ uri: `${base}/DCIM/Camera/VID_2026.mp4`, kind: "video", duration: 12 })).toBe(false);
  });

  it("conserva archivos con duración desconocida (0) si la extensión es válida", () => {
    expect(isUnwantedMedia({ uri: `${base}/Music/tema.flac`, kind: "audio", duration: 0 })).toBe(false);
  });
});
