// Seconds from the start of the gesture. The second lid trails by less than one frame.
export const blinkDuration = 0.30;
const closeTime = 0.088;
const holdEnd = 0.137;
const secondEyeDelay = 0.011;

function blinkEase(t) {
  return t * t * (3 - 2 * t);
}

export function eyelidAt(seconds, right = false) {
  const t = seconds - (right ? secondEyeDelay : 0);
  const end = blinkDuration - secondEyeDelay;
  if (!(t > 0 && t < end)) return 0;
  if (t < closeTime) return blinkEase(t / closeTime);
  if (t <= holdEnd) return 1;
  return 1 - blinkEase((t - holdEnd) / (end - holdEnd));
}

// Work in eye-local coordinates, from the nose towards the outside of the face.
export function paintEyelid(ctx, sprite, node, closed) {
  const {x, y, width: w, height: h} = node;
  if (closed === 0) {
    ctx.drawImage(sprite, x, y);
    return;
  }

  const left = node.id === 'eye_l';
  const inner = 0.026, outer = left ? 0.806 : 0.819;
  const innerY = -0.12 + 0.72 * closed;
  const outerY = innerY - (left ? 0.025 : 0.065) * closed;
  const middleY = innerY - 0.10 + 0.34 * closed;
  const ink = Math.min(1, closed * 2.6);

  ctx.save();
  ctx.translate(x + (left ? w : 0), y);
  ctx.scale(left ? -w : w, h);
  if (closed < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, innerY);
    ctx.lineTo(inner, innerY);
    ctx.quadraticCurveTo(0.46, middleY, outer, outerY);
    ctx.lineTo(1, outerY - 0.10 * closed);
    ctx.lineTo(1, 1);
    ctx.lineTo(0, 1);
    ctx.closePath();
    ctx.clip();
    if (left) { ctx.translate(1, 0); ctx.scale(-1, 1); }
    ctx.drawImage(sprite, 0, 0.13 * closed, 1, 1 - 0.52 * closed);
    ctx.restore();
  }

  ctx.globalAlpha *= ink;
  ctx.fillStyle = '#100f0f';
  ctx.beginPath();
  ctx.moveTo(inner, innerY + 0.01);
  ctx.quadraticCurveTo(0.45, middleY + 0.046, outer + 0.035, outerY - 0.019);
  ctx.quadraticCurveTo(outer + 0.06, outerY + 0.015, outer, outerY + 0.063);
  ctx.quadraticCurveTo(0.43, middleY + 0.17, inner, innerY + 0.05);
  ctx.quadraticCurveTo(inner - 0.01, innerY + 0.028, inner, innerY + 0.01);
  ctx.fill();

  // These two tapered tips continue the lash shape in the original artwork.
  ctx.globalAlpha *= closed;
  ctx.beginPath();
  ctx.moveTo(outer - 0.13, outerY + 0.087);
  ctx.quadraticCurveTo(outer - 0.018, outerY + 0.008, outer + 0.045, outerY - 0.13);
  ctx.quadraticCurveTo(outer + 0.081, outerY - 0.135, outer + 0.063, outerY - 0.077);
  ctx.quadraticCurveTo(outer + 0.005, outerY + 0.063, outer - 0.076, outerY + 0.107);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(outer - 0.06, outerY + 0.056);
  ctx.quadraticCurveTo(outer + 0.068, outerY + 0.008, 0.962, outerY - 0.066);
  ctx.quadraticCurveTo(0.984, outerY - 0.055, 0.966, outerY - 0.027);
  ctx.quadraticCurveTo(outer + 0.096, outerY + 0.082, outer - 0.052, outerY + 0.108);
  ctx.fill();
  ctx.restore();
}
