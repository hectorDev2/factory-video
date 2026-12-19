import { spawn as nodeSpawn } from "node:child_process";
import nodeFs from "node:fs";
import path from "node:path";

export function createRenderQueue({ root: ROOT, spawn = nodeSpawn, fs = nodeFs }) {
  const OUTPUT = path.join(ROOT, "output"), RUNS = path.join(ROOT, "runs");
  // Una cola: los renders van de uno en uno (cada uno ya usa varios procesos de Chrome).
  const renders = { seq: 0, queue: [], jobs: new Map(), running: false };

  function pumpRenders() {
    if (renders.running || !renders.queue.length) return;
    const r = renders.jobs.get(renders.queue[0]);
    renders.running = true;

    r.status = "preparando";
    const args = [path.join(ROOT, "factory.mjs"), "render", path.join("jobs", `${r.job}.json`), "--quality", r.quality];
    if (r.only) args.push("--only", r.only);
    let child, finished = false;
    try {
      child = spawn(process.execPath, args, { cwd: ROOT });
    } catch (error) {
      return finish(null, error);
    }
    child.once("error", error => finish(null, error));
    child.once("close", code => finish(code));
    const onData = (d) => {
      r.log += d;
      if (r.log.length > 200000) r.log = r.log.slice(-100000);
      for (const line of String(d).split("\n")) {
        const m = line.match(/^@hf-progress (\{.*\})/);
        if (m) try { const p = JSON.parse(m[1]); r.pct = p.pct ?? r.pct; r.status = { capture: "capturando", encode: "codificando", assemble: "montando" }[p.code] ?? "renderizando"; } catch {}
        if (line.includes("Batch rendering")) r.status = "renderizando";
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    function finish(code, error) {
      if (finished) return;
      finished = true;
      try {
        if (error) throw error;
        const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, "jobs", `${r.job}.json`), "utf8")).template;
        const outDir = path.join(OUTPUT, tpl, r.job);
        const manifest = path.join(outDir, "manifest.json");
        const rows = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")).rows ?? [] : [];
        r.outputs = rows.filter((x) => x.output && fs.existsSync(x.output)).map((x) => path.relative(OUTPUT, x.output));
        r.experimental = fs.existsSync(path.join(outDir, "EXPERIMENTAL.txt"));
        r.status = code === 0 ? "listo" : "falló";
        if (code === 0) r.pct = 100;
        else r.error = r.log.split("\n").filter((l) => /✗|error|Error|inválid|no existe|falta/i.test(l) && !l.startsWith("@hf")).slice(-3).join("\n") || "el render falló";
      } catch (e) {
        r.status = "falló";
        r.error = e.message;
      } finally {
        renders.queue.shift();
        renders.running = false;
        pumpRenders();
      }
    }
  }

  function startRun(g) {
    const runFile = path.join(RUNS, `${g.id}.json`);
    fs.mkdirSync(RUNS, { recursive: true });
    fs.writeFileSync(runFile, JSON.stringify(g, null, 1));
    const log = fs.openSync(runFile.replace(/\.json$/, ".log"), "a");
    try {
      spawn(process.execPath, [path.join(ROOT, "generate.mjs"), runFile], { cwd: ROOT, detached: true, windowsHide: true, stdio: ["ignore", log, log] }).unref();
    } finally {
      fs.closeSync(log);
    }
  }

  return { renders, pumpRenders, startRun };
}
