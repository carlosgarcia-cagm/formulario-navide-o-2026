// Compresión de comprobantes en el navegador (canvas). Usa las reglas de proofs.js.
import { PROOF_MAX_WIDTH, PROOF_QUALITY_STEPS, fitsTarget } from './proofs.js';

const encode = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

// Redimensiona a 1000 px de ancho como máximo y codifica a WebP (o JPEG si WebP no está disponible),
// bajando la calidad hasta que pese ≤ 300 KB. Devuelve { blob, mime, bytes }. Lanza Error con texto para la persona.
export async function compressProofImage(file) {
  if (!/^image\//.test(file?.type ?? '')) throw new Error('Elige una imagen (JPG, PNG o WebP).');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('No se pudo leer esa imagen. Prueba con JPG, PNG o WebP.');
  }
  try {
    const scale = Math.min(1, PROOF_MAX_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    // Fondo blanco: un PNG con transparencia se vería negro al convertirlo a JPEG.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    // Si el navegador no sabe codificar WebP, toBlob devuelve PNG: en ese caso se usa JPEG.
    const probe = await encode(canvas, 'image/webp', PROOF_QUALITY_STEPS[0]);
    const type = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    for (const quality of PROOF_QUALITY_STEPS) {
      const blob = await encode(canvas, type, quality);
      if (!blob) break;
      if (fitsTarget(blob.size)) return { blob, mime: blob.type, bytes: blob.size };
    }
    throw new Error('La imagen sigue pesando más de 300 KB. Prueba con una foto más pequeña o con menos detalle.');
  } finally {
    bitmap.close?.();
  }
}
