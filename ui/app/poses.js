function poseBuildScenes() {
  const box = $("#poseScenes"); if (!box) return;
  const count = Math.max(1, Math.min(30, Number($("#poseCount").value) || 10));
  const seconds = Math.max(1, Math.min(60, Number($("#poseSeconds").value) || 6));
  $("#poseCount").value = count; $("#poseSeconds").value = seconds;
  $("#poseTotal").textContent = `Duración total: ${count * seconds} s`;
  const previous = $$("#poseScenes [data-scene]").map((card) => ({ image: $(".pose-image", card).files[0] }));
  box.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const start = i * seconds, end = start + seconds, card = document.createElement("section");
    card.className = "gu-idea"; card.dataset.scene = String(i + 1);
    card.innerHTML = `<b>Escena ${String(i + 1).padStart(2, "0")} · ${mmss(start)}–${mmss(end)}</b><label class="field">Lámina de esta escena · 6 poses en orden<input class="pose-image" type="file" accept="image/*" /></label><span class="hint pose-filename">Adjuntá la imagen con las seis viñetas de la escena ${i + 1}.</span>`;
    if (previous[i]?.image) { const dt = new DataTransfer(); dt.items.add(previous[i].image); $(".pose-image", card).files = dt.files; $(".pose-filename", card).textContent = previous[i].image.name; }
    $(".pose-image", card).onchange = () => { $(".pose-filename", card).textContent = $(".pose-image", card).files[0]?.name || "Adjuntá una imagen que contenga las seis viñetas ordenadas."; };
    box.append(card);
  }
}
async function savePoseManifest() {
  const client = $("#guClient").value, name = $("#guName").value.trim() || "historia-pixel-art";
  const cards = $$("#poseScenes [data-scene]"), sceneSeconds = Math.max(1, Number($("#poseSeconds").value) || 6);
  if (!client) return toast("Elegí un cliente para guardar las láminas.", true);
  if (!$("#guScript").value.trim()) return toast("Pegá el guion completo con narración, tiempos y acciones.", true);
  if (!cards.length) return toast("Primero crea las escenas.", true);
  for (const [i, card] of cards.entries()) {
    if (!$(".pose-image", card).files[0]) return toast(`Adjunta la lámina de seis poses de la escena ${i + 1}.`, true);
  }
  const btn = $("#poseExport"), status = $("#poseStatus"), folder = `poses-${slug(name).slice(0, 36) || "proyecto"}`; btn.disabled = true; status.textContent = "Guardando láminas…";
  try {
    const scenes = [];
    for (const [i, card] of cards.entries()) {
      const number = i + 1, slot = `${folder}-escena-${String(number).padStart(2, "0")}`, file = $(".pose-image", card).files[0];
      const q = new URLSearchParams({ project: client, slot, file: file.name });
      const res = await fetch(`/api/media/upload?${q}`, { method: "POST", body: file });
      const out = await res.json(); if (!res.ok) throw new Error(out.error || `No se pudo subir ${file.name}`);
      scenes.push({
        scene: number, start_seconds: i * sceneSeconds, end_seconds: (i + 1) * sceneSeconds,
        image: { file: file.name, path: `media/${client}/${slot}/${file.name}` },
      });
    }
    const manifest = {
      schema: "factory.keypose-story.v1", title: name, client, format: "9:16", fps: 24,
      visual_style: $("#poseStyle").value.trim(), character_continuity: $("#poseContinuity").value.trim(),
      script: $("#guScript").value.trim(),
      scene_count: scenes.length, scene_duration_seconds: sceneSeconds, total_duration_seconds: scenes.length * sceneSeconds,
      animation: { source: "six_key_poses_per_scene", interpolation: "infer key poses and in-betweens from the supplied script and reference sheet", voice: { voice_id: $("#guVoz").value || null, instruction: "derive narration from the supplied script and synchronize it to the stated scene timings" } },
      scenes,
    };
    const json = JSON.stringify(manifest, null, 2), key = `factory.poses.${slug(client)}.${slug(name)}`;
    localSet(key, json); $("#poseManifest").value = json;
    $("#poseDownload").disabled = $("#poseCopy").disabled = false;
    status.textContent = `${scenes.length} láminas guardadas. Manifiesto listo para descargar o copiar.`;
  } catch (e) { status.textContent = e.message; toast(e.message, true); }
  finally { btn.disabled = false; }
}
function downloadPoseManifest() {
  const file = new Blob([$("#poseManifest").value], { type: "application/json" }), url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url; a.download = `${slug($("#guName").value || "historia")}-poses.json`; a.click(); URL.revokeObjectURL(url);
}
