# Gold Miner

A keyboard-controlled **Gold Miner** game that runs **100% offline** in your browser — no internet, no ads, no build step, no dependencies. Just open the file and play.

This is an original **clean-room reimplementation** of the classic gold-mining arcade game: I wrote all the code and drew all the graphics with the HTML5 canvas, so nothing here copies the artwork, sound, or code of any commercial version. Same *gameplay*, original everything.

## How to play

Double-click **`index.html`** (or right-click → Open With → your browser). That's it — it works with Wi‑Fi turned off.

### Goal
Each level gives you a **money goal** and **60 seconds**. Lower the swinging claw to grab gold, gems, and mystery bags before time runs out. Reach the goal to advance; miss it and it's game over.

### Controls

| Key | Action |
| --- | --- |
| **↓ Down** or **Space** | Drop the claw |
| **↑ Up** | Use dynamite — blows up whatever the claw is holding (handy for heavy rocks) |
| **Enter** | Start / continue / begin next level |
| **1–5** | Buy the matching item in the shop |
| **P** | Pause / resume |
| **M** | Mute / unmute |

### Tips
- **Heavy things pull up slowly.** Big gold and rocks crawl to the surface; diamonds zip up fast.
- **Timing is everything** — the claw swings like a pendulum, so fire when it lines up with what you want.
- **Rocks are nearly worthless** unless you buy the Rock Collector's Book. If your claw grabs a rock and time is short, blow it up with dynamite and try again.
- **Mystery bags `?`** turn into gold, a gem, or (rarely) a dud. A Lucky Clover tilts the odds in your favor.

### Shop (between levels)
| Item | Effect |
| --- | --- |
| 🧨 Dynamite | +1 stick. Stackable. |
| 🥤 Strength Drink | Pull 40% faster — next level only. |
| 🍀 Lucky Clover | Better mystery bags — next level only. |
| 📖 Rock Collector's Book | Rocks worth double. Permanent. |
| 💎 Diamond Polish | Gems worth +50%. Permanent. |

## What's in the box
- `index.html` — page + menus/overlays
- `style.css` — styling
- `game.js` — all game logic (physics, levels, shop, rendering, sound)

No frameworks. No network calls. Sound is generated in code with the Web Audio API, so there are no audio files to load.

## About the "original" this is based on
Popular web versions (e.g. on CrazyGames) show ads and require an internet connection, and their art/audio are copyrighted. This project deliberately avoids all of that: it reproduces the *mechanics* only, with fresh code and hand-drawn canvas graphics, so it's safe to keep, tweak, and run locally forever.

## License
MIT — see [LICENSE](LICENSE).
