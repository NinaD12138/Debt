# 马来西亚老式组屋 · 住户门前（旧暖黄横版）

横版近景，1920 × 1080。完整场景是 scene.png。解压后双击 preview.html 可以开门，也能控制单个图层。门扇、木纹与把手沿用既有素材。门牌 3-07 为虚构编号，可单独隐藏或替换。

简易接入时，把 img/hallway.png 放在底层，再将 img/door.png 放在其上。两图都是 1920 × 1080，左上角均对齐 (0, 0)。透明门图的左侧门轴在画布 (696.79, 598.25)。

把整个目录放到前端静态资源目录，即可复用上一个素材包的加载方式。场景 ID 为 apartment_hall。以下示例假设页面已有一个 canvas 元素，资源目录为 /apartment-hall-wide/。

```js
import { loadRig } from '/apartment-hall-wide/scene-rig.mjs';
const room = await loadRig('apartment_hall');
const canvas = document.querySelector('canvas');
canvas.width = room.width;
canvas.height = room.height;
const ctx = canvas.getContext('2d');
function renderDoor(angleDegrees) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  room.draw(ctx, {
    leaf_rig: { scaleX: Math.cos(angleDegrees * Math.PI / 180) }
  });
}
renderDoor(0);
```

manifest.json 按由后向前的顺序列出各层。x、y 是裁切后 PNG 在原始画布中的左上角。pivot 是画布坐标；anchor 是旋转中心在该 PNG 内的像素位置。leaf_rig 的锚点在左侧门轴上，把手和两道木纹会随门扇转动。要让开门后显示项目自己的室内场景，可在这组图层下放置内景并隐藏 opening。

独立 PNG 图层

- opening — 门洞
- hall_wall — 走廊墙面
- terrazzo_floor — 水磨石地面
- wall_notices — 墙上纸告示
- vent_blocks — 通风花砖
- louvre_window — 百叶玻璃窗
- doorbell_conduit — 门铃与明线管
- unit_number — 门牌
- leaf — 木门门扇
- grain_upper — 上木纹
- grain_lower — 下木纹
- knob — 门把手
- doormat — 门前脚垫
- slipper_l — 左拖鞋
- slipper_r — 右拖鞋
