# The Job Poster

Open `preview.html` to play the seven-scene prologue in English. If the browser requires a gesture before playing audio, tap the picture to start the first scene with sound. Each scene holds its final frame until the player clicks or taps. Enter and Space also advance the story when the scene has keyboard focus. A final tap on the last scene fires the completion event.

| Scene | Video | Still |
| --- | --- | --- |
| At My Door | `intro_home_visit.mp4` | `home-visit.png` |
| One More Week | `intro_home_smash.mp4` | `home-smash.png` |
| On the Tiles | `intro_home_fall.mp4` | `home-fall.png` |
| Past Due | `intro_01_debt.mp4` | `01-debt.png` |
| The Job Poster | `intro_02_advert.mp4` | `02-advert.png` |
| Off the Wall | `intro_03_peel.mp4` | `03-peel.png` |
| Badge 018 | `intro_04_hired.mp4` | `04-hired.png` |

## Web integration

Copy the contents of `web/` into the game, preserving their relative paths. Load the stylesheet and mount the opening in an empty container. In this example, `startFirstLevel` is the host game's level entry point.

```html
<link rel="stylesheet" href="./debt-intro.css">
<div id="opening"></div>
```

```js
import { mountDebtIntro } from './debt-intro.mjs'

const opening = await mountDebtIntro(document.querySelector('#opening'), {
  onComplete() {
    opening.dispose()
    startFirstLevel()
  }
})
```

The component also emits a bubbling `debtintrocomplete` event. When hosting the clips separately, pass their directory URL as `videoAssets`. The returned controller exposes `next()`, `restart()` and `dispose()`. With reduced motion enabled, the player shows the captioned still and plays the sound for that scene. Moving to another scene stops the previous sound immediately.

## Artwork and playback

- `web/assets/video/` contains seven 1920 × 1080 H.264 clips at 60 fps. Each clip has English captions burned into the picture and a stereo 48 kHz AAC track. Play each clip once, hold the last frame, and bind advancing to player input.
- In the first three scenes, the visitor's knock and footsteps give way to a cup scraping and breaking on the tiles, then a muffled blow and the protagonist falling. The street and office scenes retain their original mixes: a coin, passing traffic, peeling tape and an office stamp.
- `web/assets/debt-intro/stills/` contains seven captioned PNG end frames and JPEG starting frames, so loading the next scene keeps its ending out of view. The interactive player uses the finished videos directly. The entire picture is the tap target.
- `web/assets/debt-intro/` contains the home entrance, side-table and tile-floor backgrounds, two poses of the collector, a patterned cup with matching pieces, the protagonist’s bracing hand, the street and office backgrounds, and the transparent character, hand, wallet, payment notice, recruitment poster, employee record, ink stamp, rubber stamp, staff badge and lanyard.
- To render an individual frame, initialise a canvas with `const scene = await createDebtIntroScene(canvas)` and call `scene.draw(2, 0.85)`. The scene index is zero-based and the time is in seconds. Omitting the time renders the final frame. You can toggle the `background`, `hero`, `collector` and `props` layers through a third options argument.

The order in the table is the playback order. The four existing street and office clips retain their original filenames. `chapters[i].id` is the stable scene identifier.

<details>
<summary>Illustration prompts</summary>

The painted environments and collector poses were produced with the project’s gpt-image-2 CLI workflow using the earlier flat illustration and collector sprite as visual references. The props, lettering and animation were composed locally.

### Entry

Use case: illustration-story. A brand new hand-painted 16:9 game environment plate, matching the reference's Malaysian low-cost flats, warm faded ochre gouache, muted jade, dry fine paper grain and wonky dark umber ink. First person INSIDE a tiny worn flat looking OUT through its open timber front door. One dominant central rectangular door opening, about 42% of image width, running from y=7% to y=82%, with an EMPTY, sunlit cream-and-mint open-air access corridor beyond. Door leaf swung inward on far right, its dark wooden panels forming a framing strip; original small old door chain hanging loose on the interior jamb. Old scuffed yellow plaster and tiled skirting on left, cheap wall switch, one bill envelope tucked under a pin near left edge. Bottom quarter old buff and terracotta square tiles. Sparse, lived-in, low-budget, unexaggerated. Side lighting from corridor, slightly darker interior. Deliberately front-facing eye-level composition with spacious clear centre for separately animated stocky short cartoon visitor. Do not draw ANY people, shadows of people, hands, tables, cups, text, letters, digits, signatures, subtitle boxes, borders, logos, screen UI or watermark.

### Table

Use case: illustration-story. New 16:9 background plate, same warm aged Malaysian flat and restrained illustrated style as the reference. Wobbly dark-umber ink outlines and matte ochre gouache on rough paper, bold simple cartoon shapes. Inside a very modest Malaysian apartment, shot angled DOWN at a small EMPTY worn wooden side table on the LEFT half of the scene and plenty of cream and terracotta square floor tiles on the RIGHT. Strong diagonal from top left toward middle at x=48%, y=60%, the front-right table edge and a thin dark wooden table leg form an unmistakable drop to the tile floor. Edge of an old cane chair against distant peeling yellow plaster wall and faded sage skirting in upper left; light from the doorway along top right creating oblique late afternoon shadow. Pavement not visible. Cinematic close-up, just enough room for an animated cup to start on the wooden table at x=32%, y=35%, and land on the floor at x=65%, y=66%. Stable sparse shapes and warm tactile ink texture. No objects at all on table, no people, hands, cups, crockery, debris, figures, words, signs, borders or UI. The cup and figures will be added as separate sprites.

### Floor

Use case: illustration-story. New 16:9 hand inked animation background, same worn Malaysian low-cost flat as style reference: scuffed butter-ochre walls, faded sage skirting, large matt checker tiles alternating light buff and dull terracotta. Subjective shot FROM FLOOR LEVEL close to the tiles, tilted 7 degrees, lens almost level with floor. Near floor tiles fill bottom two thirds; a little wooden side table with one square leg and a cheap cane chair partly visible against wall at the far left. At far right an open old timber apartment door gives a strip of yellow corridor light across dusty floor. Clear centre for separately animated hand, ceramic pieces and boots. Quiet late-afternoon illumination, restrained vintage gouache and dark umber outlines, cel-animation background on textured paper. No people, no shoes, no human silhouette, no hand, no shards, no mugs, no broken objects, no printed text, no subtitles or frame. No crime imagery.

### Visitor

Use case: illustration-story. Draw a single original full-body cartoon character sprite for the illustrated game shown in the reference. Match the odd abstract, slightly deadpan paper-cut animation: adult with oversized broad head, blunt angular brows and minimal graphic facial features, small stout torso, short simplified legs and thick irregular ink outlines, flat warm gouache with slight paper speckles. A stocky middle-aged visiting debt collector, front view, short swept-back dark hair, firm pursed mouth, heavy-lidded eyes, plain OXBLOOD BURGUNDY button overshirt with sleeves to the wrist, a mustard undershirt, charcoal trousers, big brown shoes. One hand clutches a flat worn receipt book against his chest; his other hand reaches out palm up, impatiently demanding payment. Adult, mundane local office collector; unapologetically stern. NO sunglasses, hat, beard, necktie, weapon, logos or text. Full figure from hair to soles, all fingers/toes clear of the borders, one character only, CENTERED, big within shot. No setting and NO drop shadow, floor line or ambient gradient. The complete background around him must be flat, pure saturated chroma green #00ff00 for removal, and no green pixels on character. One clean connected silhouette, drawn not 3D, not realistic.

### Impact Pose

Use case: illustration-story. Create an alternate action sprite of EXACTLY the same original cartoon man shown in the reference, on identical flat chroma green #00ff00 background. Exact burgundy overshirt, mustard undershirt, black hair and heavy brows, same adult cartoon proportions, flat watercolor paper texture and dark ink. New gesture: the hand that was previously extended palm-up is now a LARGE FORESHORTENED CLOSED FIST thrust toward the camera on the viewer's RIGHT half, significantly in front of his chest, closer to the lens than his face. In this exaggerated comic perspective it is nearly as large as his head. An unmistakable visible burgundy sleeve connects this fist directly to his shoulder. Body leans toward the viewer, scowling face still visible on the left of the raised fist. The other hand still holds the tan ledger against his chest on the viewer's left and is clearly visible. A single adult man, exactly two arms and two hands, no other figure, no background, all of head, fist, legs and shoes fully within frame. Flat green around complete figure, no floor or cast shadow, no green clothing. Center the figure with generous green margins, strongest silhouette at fist and shoulder. Non-graphic cartoon action panel, no injuries, blood, weapons, marks, text or graphics.

### Curb

Use case: illustration-story. Create a NEW 16:9 full-bleed animation background plate. The reference is style only: reproduce the Malaysian flat cartoon game's slightly wobbly dark umber ink, flat ochre gouache, worn paper texture, big simplified shapes and matte soft shadows. First-person view looking steeply down while sitting at the curb outside a Malaysian shophouse five-foot way. Late afternoon. An intimate composition about having almost nothing left. At the far upper LEFT the old oxblood and cream fan-pattern mosaic walkway transitions diagonally into a high cream concrete curb, a short rectangular storm drain with a few slots top centre-right, and dusty sunlit warm grey asphalt on the lower right. Mix worn green-grey, warm ochre, dark umber shadows and small fragments of faded red road paint. A tiny papery dry leaf by the drain; long shadow from an unseen railing cuts across the asphalt. Bold, sparse shapes, visual storytelling in the same illustrated cartoon universe as reference; all forms deliberately simplified and slightly wonky. Frame close on the ground, no horizon, no buildings, sky, ink lettering, money, wallet, person, shoes, hands, papers, posters, titles, captions, borders or UI. Foreground objects will be added in animation.

### Street

Use case: illustration-story. Draw a new full-bleed 16:9 landscape background for the same hand-drawn 2D cartoon adventure as the reference. Use reference STYLE ONLY: wobbly dark brown ink outlines, flat matte gouache, slight paper grain and distressed painted plaster, warm butter-ochre, jade and muted rust. Street-level exterior of a weathered Malaysian corner shophouse. Deliberate composition for adding a separate paper poster. The RIGHT 67 percent of the frame is a broad, mostly frontal, light ochre plaster exterior wall, with enough clean open wall from x=52% through x=83%, y=12% through y=78%. Leave this specific zone completely free of ANY objects, seams, old notices or their shadows. The wall has a faded dusty sage green dado only at its bottom quarter and a thin stone skirting with a narrow five-foot-way pavement beneath. Slight scuffs, chips and hairline fractures near the edges. At the left edge of the wall there is a blue-grey drainpipe; further LEFT, a Malaysian five-foot way receding in perspective: muted russet corrugated awning, old timber shutter, distant row of low shophouses, overhead cables, warm afternoon light and pale sky. Old local charm; slightly absurd and sparse rather than detailed digital concept art. Gentle sun light from upper left, warm but not sepia monochrome. Eye-level 35mm composition with depth on the left contrasting the broad flat wall on the right. Empty street, absolutely no people, characters, motorcycles in foreground, posters, lettering, shop names, logos, doors in the hero area, captions, watermarks or UI.

### Desk

Use case: illustration-story. NEW full-bleed 16:9 landscape shot of a tiny Malaysian shophouse employment office, strictly overhead / near-orthographic view looking straight down on a worn and faded jade green laminate wooden desk. Reference for drawing style only: match its thick irregular dark umber outlines, hand-painted matte cartoon colours and subtle watercolour paper tooth, warm yellow afternoon sunlight. Warm honey wooden desk trim along bottom. Frame like an editorial illustrated movie still with gentle diagonals and lots of clear negative space. Props inhabit the perimeter ONLY: an old black rotary landline partly cropped top left with coiled cord; two worn buff file folders cropped at top right; a small dark red square open ink pad at the far upper right margin. Soft angled slats of warm daylight from a louvre cross the left side of the desk. The whole centre and its right-middle are completely EMPTY worn green desktop for later overlay of an appointment form, badge and wrist. Rich muted teal desk against caramel wood, shadows in umber. No hands, people, coins, banknotes, paperwork or forms in centre, badge, printing, words, watermarks, interface or subtitles. Original stylised game illustration, not a photo or 3D render.

</details>
