#!/usr/bin/env bash
set -euo pipefail

# Auto-generated FFmpeg stitch script for Shopee Video / TikTok / IG Reels
# Product: ROJECO 2L Pet Automatic Feeder WiFi Can Be Timed Quantitative WAutomatic Pet Feeder
# Output:  final_9x16.mp4 (1080x1920, -14 LUFS audio, ASS/SRT safe-zone captions)

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Error: ffmpeg is not installed. Install ffmpeg (brew install ffmpeg / sudo apt-get install ffmpeg) and re-run ./stitch.sh"
  exit 1
fi

# Collect input clips (3D cutaway first, then any generated or manually dropped UGC clips)
CLIPS=()
[ -f "3d_cutaway.mp4" ] && CLIPS+=("3d_cutaway.mp4")
for f in ugc_scene_*.mp4 veo_scene_*.mp4; do
  [ -f "$f" ] || continue
  skip=false
  for existing in "${CLIPS[@]}"; do [ "$existing" = "$f" ] && skip=true; done
  [ "$skip" = false ] && CLIPS+=("$f")
done

if [ "${#CLIPS[@]}" -eq 0 ]; then
  echo "No video clips found in $DIR yet. Drop your Flow/Veo/UGC .mp4 clips here as ugc_scene_1.mp4, ugc_scene_2.mp4, then run ./stitch.sh"
  exit 0
fi

NORM_LIST="concat_list.txt"
: > "$NORM_LIST"
idx=0
for clip in "${CLIPS[@]}"; do
  idx=$((idx + 1))
  out_norm="norm_${idx}.mp4"
  ffmpeg -y -i "$clip" -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30" -c:v libx264 -pix_fmt yuv420p -an "$out_norm"
  echo "file '$out_norm'" >> "$NORM_LIST"
done

ffmpeg -y -f concat -safe 0 -i "$NORM_LIST" -c copy stitched_raw.mp4

VF_FILTER="scale=1080:1920"
if [ -f "subtitles.ass" ]; then
  VF_FILTER="ass=subtitles.ass"
elif [ -f "subtitles.srt" ]; then
  VF_FILTER="subtitles=subtitles.srt:force_style='FontName=Arial,FontSize=18,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=1,Alignment=2,MarginV=120'"
fi

# Normalize voiceover to broadcast -14 LUFS loudness standard (TikTok / Shopee Video)
if [ -f "voiceover.mp3" ]; then
  ffmpeg -y -i stitched_raw.mp4 -i voiceover.mp3 -vf "$VF_FILTER" -af "loudnorm=I=-14:TP=-1.5:LRA=11" -map 0:v:0 -map 1:a:0 -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart "final_9x16.mp4"
else
  ffmpeg -y -i stitched_raw.mp4 -vf "$VF_FILTER" -c:v libx264 -pix_fmt yuv420p -movflags +faststart "final_9x16.mp4"
fi

rm -f norm_*.mp4 stitched_raw.mp4 "$NORM_LIST"
echo "Done! Final vertical video saved to: $DIR/final_9x16.mp4"
