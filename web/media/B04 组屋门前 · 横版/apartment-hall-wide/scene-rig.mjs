/** Load a scene from its manifest and draw it into a Canvas 2D context. */
export async function loadRig(id, manifestURL = new URL('./manifest.json', import.meta.url)) {
  const url = new URL(manifestURL, document.baseURI);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: ${response.status}`);
  const { rigs } = await response.json();
  if (!Object.hasOwn(rigs, id)) throw new Error(`Unknown rig: ${id}`);
  return createRig(rigs[id], url);
}

export async function createRig(spec, baseURL) {
  const images = new Map();
  await Promise.all(spec.nodes.filter(node => node.type === 'sprite').map(async node => {
    const image = new Image();
    image.src = new URL(node.src, baseURL).href;
    await image.decode();
    images.set(node.id, image);
  }));

  return {
    width: spec.canvas.width,
    height: spec.canvas.height,
    nodes: spec.nodes,
    // The caller controls clearing and the outer scale. All pose entries are optional.
    draw(ctx, pose = {}) {
      const evaluated = new Map();
      for (const node of spec.nodes) {
        const parent = evaluated.get(node.parent);
        const state = pose[node.id] ?? {};
        const visible = (parent?.visible ?? true) && (state.visible ?? node.visible ?? true);
        const matrix = parent ? DOMMatrix.fromMatrix(parent.matrix) : new DOMMatrix();
        const [px, py] = node.pivot;
        matrix.translateSelf(px + (state.x ?? 0), py + (state.y ?? 0));
        matrix.rotateSelf(state.rotation ?? 0);
        matrix.scaleSelf(state.scaleX ?? 1, state.scaleY ?? 1);
        matrix.translateSelf(-px, -py);
        evaluated.set(node.id, { matrix, visible });
        if (!visible || node.type !== 'sprite') continue;
        ctx.save();
        ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
        ctx.drawImage(images.get(node.id), node.x, node.y);
        ctx.restore();
      }
    }
  };
}
