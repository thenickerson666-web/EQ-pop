# Танцовщица: промты для ChatGPT

Всё делается в одном чате, чтобы персонаж не менялся.

## 1. Персонаж (сделай один раз и добейся, чтобы нравилась)

```
Pixel art game sprite of an original character: an adult woman, about 25 years old, street dancer.
Long neon-red high ponytail, black cropped bomber jacket with yellow trim, graphite sports top,
wide black cargo pants, chunky white platform sneakers, big headphones around the neck.
Full body, front view, standing, feet fully visible.
Crisp 16-bit pixel art, hard edges, no anti-aliasing, limited palette, dark outline.
Flat solid pure green background (#00FF00). No floor, no shadow, no text.
```

## 2. Спокойный танец → сохранить как `dancer/calm_4x2.png`

```
Using exactly the same character, make a sprite sheet of a relaxed groove dance loop.
8 frames in a grid of 4 columns and 2 rows, all cells the same size, read left to right, top to bottom.
Soft hip sway and shoulder bounce, small steps. Frame 8 must flow back into frame 1.
Same character size, same outfit and colors in every frame, feet on the same baseline,
character centred in each cell with empty margin around, nothing crosses cell borders.
Flat solid pure green background (#00FF00). No grid lines, no numbers, no text, no shadow.
```

## 3. Жёсткий танец → `dancer/hard_4x2.png`

```
Same character, same sheet layout and same rules (8 frames, 4 columns x 2 rows, green background).
Now a high-energy drop dance loop: wide stance, strong arm throws, ponytail whipping around,
big hip and knee movement, one low crouch frame and one jump-ready frame. Frame 8 flows into frame 1.
```

## 4. Ещё жёстче (по желанию) → `dancer/hard2_4x2.png`

```
Same character, same sheet layout and rules. A second drop loop: spin with her back to the viewer,
hair flip, then a sharp pose facing front with one arm pointing up.
```

## Плавность: промежуточные кадры

Прикрепи к сообщению готовый лист и попроси:

```
Here is a sprite sheet of 8 dance frames. Make the in-between frames for it: a new sheet with 8 frames,
4 columns x 2 rows. Frame N of the new sheet is the pose exactly halfway between frame N and frame N+1
of the attached sheet (frame 8 is halfway between frame 8 and frame 1). Same character, size, colors,
baseline, cell layout and flat green background (#00FF00). No text, no grid lines.
```

Назови файл как исходный, добавив `_mid`: для `hard_a_4x2.png` это `hard_a_mid_4x2.png`.
Кадры встанут через один, и танец пойдёт вдвое подробнее.

## Как подключить

Положи файлы в папку `dancer`, потом в трее: правый клик по значку → «Перезагрузить».
Фон вырежется сам. Файлы с именем на `calm` играют на тихих местах, остальные на громких.
Последние цифры в имени задают сетку (`4x2` = 4 колонки, 2 ряда). Если GPT выдал другую, переименуй файл.

## Второй персонаж: танцовщица на пилоне → папка `dancer/pole`

Всё в одном новом чате. Сначала персонаж:

```
Pixel art game sprite of an original character: an adult woman, about 28 years old, professional pole dance athlete.
Platinum bob haircut with a violet streak, black sporty crop top, short black pleated mini skirt with shorts under it,
black high heel platform boots, athletic build. Full body, front view, feet fully visible.
Crisp 16-bit pixel art, hard edges, no anti-aliasing, limited palette, dark outline.
Flat solid pure green background (#00FF00). No floor, no shadow, no text.
```

`calm_a_4x2.png`:

```
Using exactly the same character, make a sprite sheet of a slow, graceful pole dance routine (artistic pole sport).
8 frames, 4 columns x 2 rows, all cells the same size. In EVERY cell there is one straight thin silver vertical pole
exactly in the horizontal centre of the cell, running from the very top edge to the very bottom edge of the cell.
Moves: walking around the pole holding it with one hand, a slow lean away, a gentle step spin. Frame 8 flows into frame 1.
Same size, outfit and colors in every frame, nothing crosses cell borders.
Flat solid pure green background (#00FF00). No grid lines, numbers, text or shadow.
```

`hard_a_4x2.png`:

```
Same character, same layout and pole rules. An energetic acrobatic pole trick routine: fireman spin, climb,
a carousel spin with legs extended, a confident pose holding the pole. Frame 8 flows into frame 1.
```

`hard_b_4x2.png`:

```
Same character, same layout and pole rules. Another acrobatic sequence: jump into a chair spin, layback,
hair flying, controlled landing. Frame 8 flows into frame 1.
```

## Настукивание (пауза без бочки)

Сохранить в папку персонажа как `idle_a_4x2.png`. Прикрепи к промпту любой готовый лист этого персонажа как образец.

```
Sprite sheet of the SAME pixel-art character as in the attached image: same face, hair, clothes, proportions, pixel size.
Grid 4 columns x 2 rows, 8 frames, 1536x1024, flat chroma-key green background (#00FF00), no shadows, no text.
The character stands relaxed and keeps the beat while waiting for the music to kick in. The 8 frames are a seamless loop of 4 beats:
odd frames (1,3,5,7) are ON the beat: the toe of the front foot taps the floor, knees slightly bent, head nods down;
even frames (2,4,6,8) are between beats: toe lifted, knees straight, head up.
Beats 1-2 look to one side, beats 3-4 to the other. Hands relaxed, one may snap fingers on beats 2 and 4.
Feet stay on the same spot, the body does not travel, same scale in every frame.
```
