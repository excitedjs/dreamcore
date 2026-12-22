// Thin JS host: load the Rust/WASM core and hand the canvas to it.
// All simulation, generation and rendering logic lives in Rust.
import initWasm, {
  boot, engine_name, material_texture_indices, material_texture_sizes, upload_material,
  sign_texture_size, upload_sign,
} from './pkg/dc_app.js';

const hud = document.getElementById('hud');
const errBox = document.getElementById('err');

function showError(error) {
  console.error(error);
  errBox.style.display = 'block';
  errBox.textContent = String(error && error.stack ? error.stack : error);
  hud.textContent = '初始化失败';
}

async function materialAsset(file) {
  const response = await fetch(new URL(`assets/${file}`, import.meta.url));
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response;
}

function pixelReader(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable for material decoding');
  ctx.globalCompositeOperation = 'copy';
  ctx.imageSmoothingQuality = 'high';
  return async (file) => {
    const response = await materialAsset(file);
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
    try {
      ctx.drawImage(bitmap, 0, 0, size, size);
      return new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer);
    } finally {
      bitmap.close();
    }
  };
}

async function loadMaterialTextures() {
  const calibrations = await (await materialAsset('materials.json')).json();
  const [albedoSize, surfaceSize] = material_texture_sizes();
  const readAlbedo = pixelReader(albedoSize);
  const readSurface = pixelReader(surfaceSize);
  const indices = material_texture_indices();

  // Bound decoded memory and upload each small batch together, so the renderer
  // only needs to refresh the texture-array mipmaps once per batch.
  for (let i = 0; i < indices.length; i += 3) {
    const layers = await Promise.all(Array.from(indices.slice(i, i + 3), async (index) => {
      try {
        const [albedo, surface, height] = await Promise.all([
          readAlbedo(`m${index}.webp`),
          readSurface(`n${index}.webp`),
          readSurface(`h${index}.webp`),
        ]);
        // Original packing: keep normal XY and roughness intact and put height
        // into alpha after canvas readback to avoid premultiplying those channels.
        for (let byte = 0; byte < surface.length; byte += 4) surface[byte + 3] = height[byte];
        return { index, albedo, surface };
      } catch (error) {
        console.warn(`[dreamcore-rust] material ${index} uses procedural detail`, error);
        return null;
      }
    }));
    for (const layer of layers) {
      if (layer === null) continue;
      const { index, albedo, surface } = layer;
      try {
        upload_material(index, albedo, surface, new Float32Array(calibrations[index]));
      } catch (error) {
        console.warn(`[dreamcore-rust] material ${index} uses procedural detail`, error);
      }
    }
  }
}

async function loadShopSigns() {
  await document.fonts.ready;
  const signs = [
    ['老郑灌汤包', '#a3261c', '#ffe0a2'],
    ['大众理发店', '#20534c', '#f2dfb1'],
    ['水饺面条', '#b3261e', '#fff0be'],
    ['百货', '#2c4c62', '#f3e2b7'],
    ['修理', '#9d2c21', '#f7e3ae'],
  ];
  const [width, height] = sign_texture_size();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable for shop signs');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [id, [text, background, ink]] of signs.entries()) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.font = 'bold 82px "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "Droid Sans Fallback", sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(text, width / 2, height / 2 + 2, width - 45);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    try {
      upload_sign(id, new Uint8Array(pixels.buffer), width, height);
    } catch (error) {
      console.warn('[dreamcore-rust] shop sign uses solid color', id, error);
    }
  }
}

try {
  await initWasm();
  const canvas = document.getElementById('gl');
  const params = new URLSearchParams(location.search);
  const seedRaw = params.get('seed');
  const seed = seedRaw !== null && /^\d+$/.test(seedRaw) ? BigInt(seedRaw) : undefined;
  boot(canvas, seed);
  hud.textContent = `${engine_name()} · 确定性城镇生成 + WebGL2 渲染`;
  loadShopSigns().catch((error) => {
    console.warn('[dreamcore-rust] shop sign textures unavailable', error);
  });
  loadMaterialTextures().catch((error) => {
    console.warn('[dreamcore-rust] material textures unavailable', error);
  });
} catch (error) {
  showError(error);
}
