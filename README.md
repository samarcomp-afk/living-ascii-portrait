# Living ASCII portrait

Open `index.html` in any browser. No server or install is needed.

- Move the cursor: characters part and the eyes follow it. Click: sends a ripple.
- Buttons at the bottom right: switch between full view and close-up, or replay the opening. They fade out when you stop moving.

## Change the feel
The settings are at the top of `wallpaper.js`: `REVEAL`, `HOLD`, `ZOOM` (seconds) and `WIND` (hair movement).

## Rebuild the portrait
    pip install opencv-python numpy
    python3 tools/build_portrait_data.py portrait.png portrait-data.js

The outlines and eye positions in that script are traced for `portrait.png`. A different image needs new ones.

The idea and look come from the "Living ASCII Portrait" project. The code here was written from scratch.
