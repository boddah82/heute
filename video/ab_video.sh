#!/usr/bin/env bash
# Vorlage "Erkennst du den Unterschied?" – A und B übereinander, laufen gleichzeitig.
# Oben erst der Einstiegstext (3 s), danach die Frage. Jede Wiederholung läuft RUNDEN-mal.
# Aufruf: ab_video.sh clipA startA endeA clipB startB endeB "Einstieg" "Frage" ausgabe.mp4 [runden=2]
set -euo pipefail
A=$1; AS=$2; AE=$3; B=$4; BS=$5; BE=$6; HOOK=$7; FRAGE=$8; OUT=$9; RUNDEN=${10:-2}
F=/usr/share/fonts/opentype/inter/Inter-Black.otf
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
printf '%s' "$HOOK"  > "$T/hook.txt"
printf '%s' "$FRAGE" > "$T/frage.txt"
DA=$(echo "$AE - $AS" | bc); DB=$(echo "$BE - $BS" | bc)
RUNDE=$(echo "if ($DA > $DB) $DA+0.3 else $DB+0.3" | bc)   # Länge einer Runde
GESAMT=$(echo "$RUNDE * $RUNDEN" | bc)

# Ausschnitt: ganze Breite, Körperbereich (bei Aufnahme von der Seite, Hochformat)
PANEL="scale=1080:1920,fps=30,setsar=1,crop=1080:930:0:240,scale=1010:-2,pad=1080:ih:35:0:color=0x111111"
LBL="fontfile=$F:fontsize=100:fontcolor=white:x=30:y=24:box=1:boxcolor=black@0.55:boxborderw=22"
TXT="fontfile=$F:fontcolor=white:fontsize=64:x=(w-tw)/2:y=62:box=1:boxcolor=black@0.6:boxborderw=26"

ffmpeg -v error -y -ss "$AS" -t "$DA" -i "$A" -ss "$BS" -t "$DB" -i "$B" \
  -filter_complex "
  [0:v]$PANEL,tpad=stop_mode=clone:stop_duration=2,trim=0:$RUNDE,setpts=PTS-STARTPTS,loop=$((RUNDEN-1)):32767:0,setpts=N/30/TB,drawtext=$LBL:text=A[a];
  [1:v]$PANEL,tpad=stop_mode=clone:stop_duration=2,trim=0:$RUNDE,setpts=PTS-STARTPTS,loop=$((RUNDEN-1)):32767:0,setpts=N/30/TB,drawtext=$LBL:text=B[b];
  color=c=0x111111:s=1080x1920:r=30:d=$GESAMT[bg];
  [bg][a]overlay=0:185:shortest=1[t1];[t1][b]overlay=0:1065:shortest=1,
  drawtext=$TXT:textfile=$T/hook.txt:enable='lt(t,3)',
  drawtext=$TXT:textfile=$T/frage.txt:enable='gte(t,3)',format=yuv420p[v]" \
  -map "[v]" -t "$GESAMT" -c:v libx264 -crf 20 -preset medium -movflags +faststart "$OUT"
echo "fertig: $OUT"
