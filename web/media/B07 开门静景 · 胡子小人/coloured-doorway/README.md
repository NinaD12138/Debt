# 3-07 门口的胡子小人

横版画布为 1920 × 1080。解压后打开 `preview.html`，可以重播木门打开、隐藏人物或切换嘴型。

| 文件 | 用途 |
| --- | --- |
| img/open.png | 胡子小人站在门槛内侧的完整场景 |
| img/closed.png | 同机位的闭门画面 |
| img/open-background.png | 开门空景，可叠加其他角色 |
| img/character.png | 透明全身人物，1127 × 1396 |
| character/layers/ | 原尺寸人物拆件，共 15 张透明 PNG |
| layers/ | 对齐场景的走廊、木门、家具、人物和脚下阴影 |
| manifest.json | 图层顺序、放置坐标、旋转中心及父子关系 |

## 播放开门动画

将整个目录部署到前端静态资源目录，在 ES 模块中调用。角度范围为 0 到 82 度，可以在每帧更新。设置 `visitor: false` 可一起隐藏人物和脚下阴影。

```js
import { loadEntry } from './coloured-doorway/entry-scene.mjs'

const scene = await loadEntry()
const canvas = document.querySelector('canvas')
canvas.width = scene.width
canvas.height = scene.height
const ctx = canvas.getContext('2d')
scene.draw(ctx, { angle: 82, visitor: true, mouth: 'open' })
```

## 单独控制五官或四肢

`scene-rig.mjs` 的 `loadRig('apartment_hall_open')` 加载开门定格的完整场景。将 `{ actor_brow_r: { y: -4 }, actor_head_rig: { rotation: 3 } }` 作为 `rig.draw(ctx, pose)` 的第二个参数，可使画面右眉上移并让头随颈部转动。每次重画前请先清空画布。

单独调用人物时，使用 `loadRig('moustache_character')`。该人物使用原尺寸图层，节点名省略 `actor_` 前缀。`_l`、`_r` 指画面左右，位移单位为画布像素，旋转单位为度。
