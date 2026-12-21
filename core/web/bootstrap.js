// Thin JS host: load the Rust/WASM core and hand the canvas to it.
// All simulation, generation and rendering logic lives in Rust.
import initWasm, { boot, engine_name } from './pkg/dc_app.js';

const hud = document.getElementById('hud');
const errBox = document.getElementById('err');

function showError(error) {
  console.error(error);
  errBox.style.display = 'block';
  errBox.textContent = String(error && error.stack ? error.stack : error);
  hud.textContent = '初始化失败';
}

try {
  await initWasm();
  const canvas = document.getElementById('gl');
  const params = new URLSearchParams(location.search);
  const seedRaw = params.get('seed');
  const seed = seedRaw !== null && /^\d+$/.test(seedRaw) ? BigInt(seedRaw) : undefined;
  boot(canvas, seed);
  hud.textContent = `${engine_name()} · 确定性城镇生成 + WebGL2 渲染`;
} catch (error) {
  showError(error);
}
