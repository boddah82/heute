#!/usr/bin/env bash
# Vorlage "Erkennst du den Unterschied?" – A, B, dann beide übereinander mit Frage.
# Aufruf: ab_video.sh clipA startA endeA clipB startB endeB "Einstieg" "Frage" ausgabe.mp4
set -euo pipefail
A=$1; AS=$2; AE=$3; B=$4; BS=$5; BE=$6; HOOK=$7; FRAGE=$8; OUT=$9
F=/usr/share/fonts/opentype/inter/Inter-Black.otf
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
printf '%s' "$HOOK"  > "$T/hook.txt"
printf '%s' "$FRAGE" > "$T/frage.txt"
DA=$(echo "$AE - $AS" | bc); DB=$(echo "$BE - $BS" | bc)
DM=$(echo "if ($DA > $DB) $DA else $DB" | bc)
SPLIT=$(echo "$DM + 1.5" | bc)

lbl() { # großes A/B oben mittig
  echo "drawtext=fontfile=$F:text=$1:fontsize=150:fontcolor=white:x=(w-tw)/2:y=130:box=1:boxcolor=black@0.55:boxborderw=40"
}
TXT="fontfile=$F:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=28:x=(w-tw)/2"

ffmpeg -v error -y \
  -ss "$AS" -t "$DA" -i "$A" -ss "$BS" -t "$DB" -i "$B" \
  -ss "$AS" -t "$DA" -i "$A" -ss "$BS" -t "$DB" -i "$B" \
  -filter_complex "
  [0:v]scale=1080:1920,fps=30,setsar=1,$(lbl A),drawtext=$TXT:textfile=$T/hook.txt:fontsize=62:y=1330:enable='lt(t,3)'[a];
  [1:v]scale=1080:1920,fps=30,setsar=1,$(lbl B)[b];
  [2:v]scale=1080:1920,fps=30,crop=1080:900:0:280,scale=950:-2,tpad=stop_mode=clone:stop_duration=5,trim=0:$SPLIT,setpts=PTS-STARTPTS,
       drawtext=fontfile=$F:text=A:fontsize=90:fontcolor=white:x=30:y=20:box=1:boxcolor=black@0.55:boxborderw=20[sa];
  [3:v]scale=1080:1920,fps=30,crop=1080:900:0:280,scale=950:-2,tpad=stop_mode=clone:stop_duration=5,trim=0:$SPLIT,setpts=PTS-STARTPTS,
       drawtext=fontfile=$F:text=B:fontsize=90:fontcolor=white:x=30:y=20:box=1:boxcolor=black@0.55:boxborderw=20[sb];
  color=c=0x111111:s=1080x1920:r=30:d=$SPLIT[bg];
  [bg][sa]overlay=65:210[t1];[t1][sb]overlay=65:1030,drawtext=$TXT:textfile=$T/frage.txt:fontsize=64:y=70[c];
  [a][b][c]concat=n=3:v=1:a=0,format=yuv420p[v]" \
  -map "[v]" -c:v libx264 -crf 20 -preset medium -movflags +faststart "$OUT"
echo "fertig: $OUT"
