# Video-Vorlagen

## `ab_video.sh` – „Erkennst du den Unterschied?“

Zwei Übungsclips (Variante A und B) werden zu einem Hochformat-Video (1080×1920, ohne Ton) zusammengesetzt:

1. A mit großem „A“, in den ersten 3 Sekunden der Einstiegstext
2. B mit großem „B“
3. A und B übereinander, darüber die Frage

Die Auflösung kommt nicht ins Video, sondern in die Beschreibung. Musik wird erst in TikTok hinzugefügt (wegen der Rechte).

**Aufruf** (Start und Ende in Sekunden, je eine saubere Wiederholung):

```bash
video/ab_video.sh clipA.mp4 17.8 23.0 clipB.mp4 17.2 22.0 "Erkennst du den Unterschied?" "Welche Variante ist richtig?" ausgabe.mp4
```

**Braucht:** ffmpeg, bc, Schrift Inter Black unter `/usr/share/fonts/opentype/inter/` (in der Claude-Cloud-Umgebung vorhanden).

**Tipps zum Filmen:** von der Seite, ganzer Körper, Hochformat, Kamera bei beiden Clips exakt an derselben Stelle, gleiche Kleidung und gleiches Licht.

**Erstes Video (03.12.2026):** Rumänisches Kreuzheben mit SZ-Stange, A = Clip `PXL_20261203_110330622`, 17,8–23,0 s; B = Clip `PXL_20261203_110504396`, 17,2–22,0 s.
