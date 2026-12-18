// Codificador de video: usa el del hardware (VideoToolbox en Mac) cuando existe, porque es 4× más rápido que x264 y el archivo sale más ligero.
// "intermedio" = paso interno que se vuelve a codificar después (más bitrate); "final" = el que se entrega.
// FACTORY_ENCODER=x264 fuerza el software (máxima calidad, más lento).
import { spawnSync } from "node:child_process";

let hw;
const hayHardware = () => (hw ??= process.env.FACTORY_ENCODER !== "x264" && spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout?.includes("h264_videotoolbox"));

export function codecVideo(uso = "final") {
  if (hayHardware()) return ["-c:v", "h264_videotoolbox", "-b:v", uso === "intermedio" ? "24M" : "12M", "-maxrate", uso === "intermedio" ? "32M" : "16M", "-pix_fmt", "yuv420p"];
  return ["-c:v", "libx264", "-crf", uso === "intermedio" ? "16" : "18", "-preset", uso === "intermedio" ? "veryfast" : "medium", "-pix_fmt", "yuv420p"];
}
