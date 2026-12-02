# Picture art direction: Common Room Games

All picture packs (animals, kitchen, toys, vehicles, shapes-colours, Naija everyday) use one style so every game looks like one product.

## Style: "cut-paper storybook"
- One object, centred, filling 70–80% of a square frame. Three-quarter or front view. No scenes and no text.
- Flat cut-paper shapes with a subtle paper grain and a soft shadow beneath. No outlines, or very thin cocoa ones (#2E2420).
- Plain warm cream background #F3EBDD, so it works in both Light and Dark mode.
- Use the suite palette where natural: tomato #C8472A, leaf #3E7A3A, mustard #E3A72F, sky #2F6FAE, plum #9A3F86. Use true colours where colour is the rule (Color Hunt, "red apple").
- Recognisable to a 4-year-old at 120px: a classic silhouette and one defining feature.
- Naija pack: everyday Nigerian versions (danfo bus, agege bread, jollof rice on a plate, mango tree).
- People: friendly and simple, with varied skin tones. No brands, logos or scary features.

## Prompt template
```
A single {ITEM}, {DETAIL}, children's picture-book illustration in a flat cut-paper collage style, subtle paper texture, simple rounded shapes, soft shadow underneath, centred, filling most of the frame, plain warm cream background #F3EBDD, colours from tomato red #C8472A, leaf green #3E7A3A, mustard #E3A72F, sky blue #2F6FAE, plum #9A3F86, no text, no outline, no other objects, square 1:1
```

## Output
Generate at 1024×1024 PNG. Clean up stray artefacts and keep the silhouette simple. Export a 512px WebP with a transparent background as well as the cream-background version. Record the tool, version and terms in `public/content/LICENSES.md`.

## First sample set (12)
cow, dog, cat, bicycle (Odd One Out round 1) · danfo bus, agege bread, jollof rice, mango tree (Naija) · red apple, spoon (kitchen) · teddy bear (toys) · blue triangle (shapes)

## QA checklist
- [ ] Recognisable by a 4-year-old with no label
- [ ] Reads at 120px on a phone and 340px on a TV
- [ ] No text, logos or extra objects
- [ ] The colour named in the item's `colours[]` really is the dominant colour
