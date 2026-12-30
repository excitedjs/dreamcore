import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertAbsolutePose, assertWalkGround, extractWindowShifts } from "./pcg-validation.mjs";
import { benchmarkPoses } from "./pcg-poses.mjs";
const [file, out, repsArg = "1"] = process.argv.slice(2);
if (!file || !out) throw Error("Provide build HTML and output JSON paths");
if (existsSync(out)) throw Error("Refusing to overwrite existing raw output: " + out);
let hadFailures = false;
const poseId = process.env.POSE_ID;
const poseFile = process.env.POSE_FILE;
if (poseFile && !poseId) throw Error("POSE_FILE requires POSE_ID");
const poses = poseFile ? JSON.parse(readFileSync(poseFile)) : benchmarkPoses;
const pose = poseId ? poses.find(item => item.id === poseId) : null;
if (poseId && !pose) throw Error("Pose not found: " + poseId);
const gpuTiming = process.env.GPU_TIMING === "1";
const headless = process.env.HEADLESS !== "0";
const movement = process.env.MOVEMENT ?? "flight";
if (!["flight", "walk"].includes(movement)) throw Error("Invalid MOVEMENT");
const zPassSetting = process.env.PCG_ZPASS ?? "default";
if (!["default", "on", "off"].includes(zPassSetting)) throw Error("Invalid PCG_ZPASS");
const quality = Number(process.env.QUALITY ?? 1);
const hour = Number(process.env.HOUR ?? 13.3);
const weather = Number(process.env.WEATHER ?? 0);
if (!Number.isInteger(quality) || quality < 0 || quality > 3 || !Number.isFinite(hour) || hour < 0 || hour >= 24 ||
    !Number.isInteger(weather) || weather < 0 || weather > 3) {
  throw Error("Invalid QUALITY, HOUR or WEATHER");
}
const reps = Number(repsArg), width = Number(process.env.WIDTH || 960), height = Number(process.env.HEIGHT || 540), warmupMs = 5e3, stationaryMs = 8e3,
  routeMeters = movement === "walk" ? 36 : 72, routeTimeoutMs = 9e4;
const launchArgs = ["--enable-gpu", "--enable-webgl", "--ignore-gpu-blocklist",
  ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
const browser = await chromium.launch({ channel: "chrome", headless, args: launchArgs });
const browserSession = await browser.newBrowserCDPSession();
let syncFlags = null;
try {
  const { arguments: args } = await browserSession.send("Browser.getBrowserCommandLine");
  syncFlags = args.filter(arg => /frame|vsync|throttl|background|occlusion|headless/i.test(arg));
} catch {
  // Some Chrome builds do not expose the automation command-line endpoint.
}
if (!syncFlags && process.platform === "darwin") {
  try {
    const { processInfo } = await browserSession.send("SystemInfo.getProcessInfo");
    const pid = processInfo.find(process => process.type === "browser")?.id;
    const command = execFileSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
    syncFlags = command.split(/\s+/).filter(arg => /^--/.test(arg) &&
      /frame|vsync|throttl|background|occlusion|headless/i.test(arg));
  } catch {
    // Record null if the host disallows process or command-line inspection.
  }
}
await browserSession.detach();
const results = {
  file: path.resolve(file), timestamp: new Date().toISOString(),
  host: { platform: os.platform(), release: os.release(), arch: os.arch(),
    cpu: os.cpus()[0]?.model, cores: os.cpus().length, browser: browser.version(),
    launchArgs, syncFlags },
  settings: { width, height, deviceScaleFactor: 1, warmupMs, stationaryMs, routeMeters,
    routeTimeoutMs, quality, hour, weather, headless, gpuTiming, zPassSetting,
    practicalCounts: process.env.PRACTICAL_COUNTS === "1", poseId: pose?.id ?? null, movement },
  runs: [],
};
function persist() {
  writeFileSync(out, JSON.stringify(results, null, 2) + "\n");
}
try {
  const seeds = (process.env.SEEDS ?? "dongfeng,731,42,1998").split(",").map((x) => x === "dongfeng" ? null : Number(x));
  if (seeds.some((x) => x !== null && !Number.isInteger(x))) throw Error("Invalid SEEDS");
  for (let rep = 0; rep < reps; rep++) for (const seed of seeds) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 }), p = await context.newPage(), cdp = await context.newCDPSession(p), errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await cdp.send("Performance.enable");
    const url = pathToFileURL(path.resolve(file)).href + (seed === null ? "" : "#seed=" + seed), start = Date.now();
    const partial = {};
    try {
      await p.goto(url, { waitUntil: "load", timeout: 9e4 });
      if (!headless) await p.bringToFront();
      await p.waitForFunction(() => window.__tour?.ready(), null, { timeout: 12e4 });
      const readyMs = Date.now() - start;
      await p.evaluate(({ hour, weather, quality, zPassSetting }) => {
        document.querySelector(`[data-q="${quality}"]`).click();
        __tour.hour(hour);
        __tour.weather(weather);
        if (zPassSetting !== "default") __tour.view.zPass = zPassSetting === "on";
        const pages = __tour.view.pages;
        if (pages) {
          const update = pages.update.bind(pages);
          window.__benchPageMs = [];
          pages.update = (...args) => {
            const t = performance.now();
            try {
              return update(...args);
            } finally {
              window.__benchPageMs.push(performance.now() - t);
            }
          };
        }
        const w = __tour.walker;
        w.yaw = -Math.PI / 2;
        w.pitch = 0;
        if (__tour.stream) {
          const t = __tour.stream, original = t.request.bind(t);
          window.__benchRequests = [];
          t.request = (...a2) => {
            const start2 = performance.now();
            return original(...a2).then((v) => {
              window.__benchRequests.push({ a: a2, ms: performance.now() - start2 });
              return v;
            }, (e) => {
              window.__benchRequests.push({ a: a2, ms: performance.now() - start2, error: String(e) });
              throw e;
            });
          };
        }
      }, { hour, weather, quality, zPassSetting });
      if (pose) {
        if (String(pose.seed) !== (seed === null ? "dongfeng" : String(seed))) {
          throw Error("Pose seed does not match requested seed");
        }
        await p.evaluate(target => {
          const { walker, stream } = __tour;
          const a = stream ? Math.round(target.worldX / 36) : 0;
          const b = stream ? Math.round(target.worldZ / 36) : 0;
          const x = target.worldX - a * 36, z = target.worldZ - b * 36;
          if (stream) stream.depart({ a, b, x, z, yaw: target.yaw, pitch: target.pitch });
          else {
            walker.stop(); walker.x = x; walker.z = z;
            walker.floorY = walker.floor(x, z, Infinity); walker.y = walker.floorY + 1.58;
            walker.yaw = target.yaw; walker.pitch = target.pitch;
          }
        }, pose);
        if (seed !== null) {
          await p.waitForFunction(() => !__tour.stream.destination && !__tour.stream.busy,
            null, { timeout: 120000 });
        }
      }
      await p.keyboard.press("KeyH");
      await p.evaluate(() => {
        __tour.state.time = 0;
      });
      await p.waitForTimeout(warmupMs);
      if (process.env.REQUIRE_WORLD_RAYS === "1") {
        await p.waitForFunction(() => __tour.view.worldRays && !__tour.stream?.raysPending,
          null, { timeout: 120000 });
      }
      if (process.env.PRACTICAL_COUNTS === "1") await p.evaluate(() => {
        const view = __tour.view, renderer = view.r, original = renderer.render.bind(renderer);
        window.__benchPractical = [];
        renderer.render = (scene, camera) => {
          const target = renderer.getRenderTarget();
          if (!view.lamps?.atlas || target !== view.lamps.atlas) return original(scene, camera);
          const before = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
          try { return original(scene, camera); }
          finally {
            const viewport = target.viewport;
            window.__benchPractical.push({
              phase: window.__benchPhase ?? "setup", time: __tour.state.time,
              calls: renderer.info.render.calls - before.calls,
              triangles: renderer.info.render.triangles - before.triangles,
              viewport: [viewport.x, viewport.y, viewport.z, viewport.w],
            });
          }
        };
      });
      if (gpuTiming) await p.evaluate((stride) => {
        const v = __tour.view, r = v.r, gl = r.getContext(), ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        window.__benchGpu = { available: !!ext, results: [], pending: [], frame: 0 };
        if (!ext) return;
        const original = r.render.bind(r);
        r.render = (scene, camera) => {
          const g = window.__benchGpu;
          if (g.frame % stride !== 0) return original(scene, camera);
          const target = r.getRenderTarget(), material = scene.overrideMaterial ?? v.screenQuad?.material;
          let label;
          if (target === v.main) label = material === v.preDepth ? "pre-depth" : "scene-color";
          else if (target === v.roof) label = "roof-shadow";
          else if (target === v.shadow) label = "far-shadow";
          else if (target === v.detailShadow) label = "near-shadow";
          else if (material === v.dome?.shader) label = "cloud-strip";
          else if (material === v.dome?.resolve) label = "cloud-resolve";
          else label = Object.keys(v).find(k => v[k] === target) ??
            Object.keys(v).find(k => v[k] === material) ?? "other";
          const query = gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          try {
            return original(scene, camera);
          } finally {
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            g.pending.push({ query, label, phase: window.__benchPhase ?? "setup", time: __tour.state.time });
          }
        };
        function poll() {
          const g = window.__benchGpu;
          g.frame++;
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
            g.disjoint = (g.disjoint ?? 0) + 1;
            for (const x of g.pending) gl.deleteQuery(x.query);
            g.pending = [];
          } else {
            g.pending = g.pending.filter((x) => {
              if (!gl.getQueryParameter(x.query, gl.QUERY_RESULT_AVAILABLE)) return true;
              g.results.push({ label: x.label, phase: x.phase, time: x.time, ms: gl.getQueryParameter(x.query, gl.QUERY_RESULT) / 1e6 });
              gl.deleteQuery(x.query);
              return false;
            });
          }
          requestAnimationFrame(poll);
        }
        requestAnimationFrame(poll);
      }, Number(process.env.GPU_STRIDE || 10));
      const settings = await p.evaluate(() => {
        const { view, walker, state, stream } = __tour, gl = view.r.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
          vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null,
          quality: view.quality, autoQuality: __tour.quality(),
          resolution: [view.main.width, view.main.height],
          viewport: [innerWidth, innerHeight, devicePixelRatio],
  screen: { width: screen.width, height: screen.height, colorDepth: screen.colorDepth },
  visibility: document.visibilityState, focused: document.hasFocus(),
          seed: stream?.seed ?? null, hour: state.hour, weather: state.weather,
          anchor: [stream?.a ?? 0, stream?.b ?? 0],
          worldX: walker.x + 36 * (stream?.a ?? 0),
          worldZ: walker.z + 36 * (stream?.b ?? 0),
          position: [walker.x, walker.y, walker.z],
          effects: { sao: view.sao, reflect: view.reflect, indirect: view.indirect },
          worldRays: view.worldRays, rayTreeAvailable: !!view.u.uRayTree.value,
          nodeLimit: view.u.uNodeLimit.value, zPass: view.zPass, projection: [...view.camera.projectionMatrix.elements],
          yaw: walker.yaw, pitch: walker.pitch, gen: stream?.gen ?? null,
        };
      });
      partial.readyMs = readyMs;
      partial.settings = settings;
      assertAbsolutePose(settings, { requested: pose });
      if (process.env.REFERENCE) {
        const ref = JSON.parse(readFileSync(process.env.REFERENCE)).runs.find(r => r.seed === seed && !r.error)?.settings;
        if (!ref) throw Error("Reference is missing the requested scenario");
        assertAbsolutePose(settings, { reference: ref });
        const mismatch = settings.resolution.some((x, i) => x !== ref.resolution[i]) ||
          JSON.stringify(settings.effects) !== JSON.stringify(ref.effects) ||
          settings.worldRays !== ref.worldRays ||
          [0, 5, 10, 14].some(i => settings.projection[i] !== ref.projection[i]);
        if (mismatch) throw Error("Reference render settings mismatch: " + JSON.stringify({ settings, ref }));
      }
      if (settings.seed !== seed || (seed !== null && settings.gen !== "v3") ||
          settings.viewport[0] !== width || settings.viewport[1] !== height ||
          settings.quality !== quality || settings.autoQuality || settings.weather !== weather ||
          (!headless && (settings.visibility !== "visible" || !settings.focused)) ||
          (zPassSetting !== "default" && settings.zPass !== (zPassSetting === "on")) ||
          Math.abs(settings.hour - hour) > .001) throw Error("Scenario mismatch: " + JSON.stringify(settings));
      async function sample(ms, moving) {
        await p.evaluate((phase) => {
          window.__benchPhase = phase;
        }, moving ? "motion" : "stationary");
        const before = await cdp.send("Performance.getMetrics");
        const routeStart = moving ? await p.evaluate(() => {
          const { walker: w, stream: t } = __tour;
          return [w.x + 36 * (t?.a ?? 0), w.z + 36 * (t?.b ?? 0)];
        }) : null;
        if (moving) {
          if (movement === "flight") {
            await p.keyboard.press("KeyF");
            await p.keyboard.down("Shift");
          }
          await p.keyboard.down("KeyW");
        }
        await p.evaluate(({ ms: ms2, moving: moving2, routeStart: routeStart2, routeMeters: routeMeters2, routeTimeoutMs: routeTimeoutMs2, checkSupport }) => new Promise((resolve) => {
          window.__benchFrames = [];
          window.__benchDrawing = [];
          window.__benchPageMs = [];
          let prev, start2;
          function frame(t) {
            if (start2 === void 0) start2 = t;
            if (prev !== void 0) window.__benchFrames.push(t - prev);
            prev = t;
            const v = __tour.view, r = v.r;
            window.__benchDrawing.push({
              calls: r.info.render.calls, triangles: r.info.render.triangles,
              geometries: r.info.memory.geometries, textures: r.info.memory.textures,
              moves: __tour.stream?.moves ?? 0, time: __tour.state.time,
  position: [__tour.walker.x + 36 * (__tour.stream?.a ?? 0),
    __tour.walker.y, __tour.walker.z + 36 * (__tour.stream?.b ?? 0)],
  floorY: __tour.walker.floorY, flying: __tour.walker.flying,
  supported: checkSupport ? __tour.walker.surfaces.some(sample =>
    Number.isFinite(sample(__tour.walker.x, __tour.walker.z))) : null,
  visibility: document.visibilityState, focused: document.hasFocus(),
              resolution: [v.main.width, v.main.height], effects: [v.sao, v.reflect, v.indirect],
              worldRays: v.worldRays, rayTreeAvailable: !!v.u.uRayTree.value,
              nodeLimit: v.u.uNodeLimit.value, zPass: v.zPass, projection: [...v.camera.projectionMatrix.elements],
              pages: { ...v.pages?.stats },
            });
            const w = __tour.walker, s = __tour.stream, d = moving2 ? Math.hypot(w.x + 36 * (s?.a ?? 0) - routeStart2[0], w.z + 36 * (s?.b ?? 0) - routeStart2[1]) : 0;
            if (moving2 && d >= routeMeters2 || !moving2 && t - start2 >= ms2 || t - start2 >= routeTimeoutMs2) {
              window.__benchSampleMs = t - start2;
              window.__benchRouteDistance = d;
              resolve();
            } else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }), { ms, moving, routeStart, routeMeters, routeTimeoutMs,
          checkSupport: movement === "walk" && seed !== null });
        if (moving) {
          await p.keyboard.up("KeyW");
          await p.keyboard.up("Shift");
        }
        const data = await p.evaluate(() => {
          const { view, walker, stream } = __tour;
          let bytes = 0, tiles = 0, rasterAccessors = 0, typedBytes = 0;
          const seen = new Set();
          const countArrays = value => {
            if (!value || typeof value !== "object" || seen.has(value)) return;
            seen.add(value);
            if (ArrayBuffer.isView(value)) { typedBytes += value.byteLength; return; }
            if (value instanceof ArrayBuffer) { typedBytes += value.byteLength; return; }
            for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
              if (Object.hasOwn(descriptor, "value")) countArrays(descriptor.value);
            }
          };
          if (stream) for (const tile of stream.active.values()) {
            tiles++;
            if (Object.getOwnPropertyDescriptor(tile, "heights")?.get) rasterAccessors++;
            for (const m of tile.meshes ?? []) bytes += (m.data?.byteLength ?? 0) + (m.index?.byteLength ?? 0);
            countArrays(tile);
          }
          return {
            elapsedMs: window.__benchSampleMs, routeDistance: window.__benchRouteDistance,
            frames: window.__benchFrames, drawing: window.__benchDrawing,
            pageUpdateMs: window.__benchPageMs, requests: window.__benchRequests ?? [],
            position: [walker.x, walker.y, walker.z],
            stream: stream ? { a: stream.a, b: stream.b, moves: stream.moves, tiles, bytes, typedBytes, rasterAccessors } : null,
            quality: view.quality,
          };
        });
        const after = await cdp.send("Performance.getMetrics"), metric = (arr, n) => arr.metrics.find((m) => m.name === n)?.value ?? null;
        data.mainThreadTaskSeconds = metric(after, "TaskDuration") - metric(before, "TaskDuration");
        data.scriptSeconds = metric(after, "ScriptDuration") - metric(before, "ScriptDuration");
        return data;
      }
      const stationary = await sample(stationaryMs, false);
      partial.stationary = stationary;
      const motion = await sample(routeTimeoutMs, true);
      partial.motion = motion;
      const absolute = (sample2) => [sample2.position[0] + 36 * (sample2.stream?.a ?? 0), sample2.position[2] + 36 * (sample2.stream?.b ?? 0)];
      const a = absolute(stationary), b = absolute(motion);
      if (!headless && [stationary, motion].some(s => s.drawing.some(f => f.visibility !== "visible" || !f.focused))) {
        throw Error("Foreground visibility or focus was lost during sampling");
      }
      motion.distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
      motion.maxIntervalMs = Math.max(...motion.frames);
      motion.windowShifts = extractWindowShifts(motion.frames, motion.drawing);
      if (movement === "walk") {
        assertWalkGround(motion.drawing, seed !== null);
        if (seed !== null && !motion.windowShifts.length) throw Error("Walking route did not shift the streamed window");
      }
      if (motion.routeDistance < routeMeters) throw Error("Route failed or timed out: " + JSON.stringify({ a, b, motion: motion.stream }));
      const gpu = gpuTiming ? await p.evaluate(() => ({
        available: window.__benchGpu.available, disjoint: window.__benchGpu.disjoint ?? 0,
        results: window.__benchGpu.results, pending: window.__benchGpu.pending.length,
      })) : null;
      const practical = process.env.PRACTICAL_COUNTS === "1"
        ? await p.evaluate(() => window.__benchPractical) : null;
      const run = { rep, seed, readyMs, settings, stationary, motion, gpu, practical, errors };
      if (errors.length) { run.error = "Browser console/page errors"; hadFailures = true; }
      results.runs.push(run);
      persist();
      console.log(JSON.stringify({ rep, seed, readyMs, frames: [stationary.frames.length, motion.frames.length], stream: motion.stream, requests: motion.requests.length, errors }));
    } catch (e) {
      hadFailures = true;
      results.runs.push({ rep, seed, error: String(e), errors, partial });
      persist();
      console.error(seed, e);
    } finally {
      await context.close();
    }
  }
} finally {
  persist();
  await browser.close();
}
if (hadFailures) process.exitCode = 1;
