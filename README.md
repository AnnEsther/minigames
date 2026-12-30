# minigames

**Game Box** is an installable web app for small games that also work offline.
Play it at https://annesther.github.io/minigames/

## Games

- **Sugar Trail:** a picture is made of sugar cubes. Send boxes of colored ants to carry it away. Ants only take cubes of their own color, and only ones they can walk to. Stuck ants wait in a slot; when every slot is stuck, you lose. You can turn your own photo into a level; it is converted on your device, checked to be winnable, and never uploaded. Your best time for each picture is kept.
- **Crystal Pictures:** a gem art kit. Every spot on the printed picture has a symbol that belongs to one bag of gems. Pour a bag into the tray, pick gems up with the waxed pen and hold them in place until they stick. Wrong gems stick too, until you lift them off with the tweezers. Finishing earns up to three stars, for accuracy and time. Tilting a phone slides the loose gems and moves the light. You can save the picture as a looping GIF with a lamp travelling around it. You can also turn your own photo into a kit; it is converted on your device and never uploaded.
- **Jigsaw Table:** pieces fall onto a table in a real 3D heap. Dig them out, sort them into six numbered drawers, and put them in the frame. Matching pieces lock together with a little tune, and a piece in its right place stays there. Choose from 12 to 1,000 pieces, use one of the painted pictures or your own photo, and beat your best time.
- **The World Falls Asleep:** a small painted woodland world to rest in when you want to sleep but can't. Put out lanterns, close curtains and tuck in animals, look at forgotten things, or lie in a boat on a lake. It grows darker, slower and quieter until only sound is left, and then that fades too. There are no points, timers or goals. It is a place to rest, not a treatment. See the [design notes](docs/the-world-falls-asleep.md).

## Install

- **iPhone or iPad:** in Safari, tap Share, then Add to Home Screen.
- **Android or computer:** in Chrome or Edge, use Install app in the menu or address bar.

Dark mode follows your device until you choose it yourself in Settings.

Progress is saved only on the device you play on.

## Development

Needs Node 22.

| Command | What it does |
|---|---|
| `npm install` | Installs everything |
| `npm run dev` | Runs the app at http://localhost:5195 |
| `npm test` | Checks the rules, the level generator and every level |
| `npm run build` then `npm run preview` | Runs the finished app, with offline support, at http://localhost:5196 |
| `npm run levels -- cat owl` | Rebuilds the named levels from `scripts/pictures.ts` (all of them without names) |
| `npm run art` | Redraws the menu artwork and app icons |

Every push to `main` is tested and published to GitHub Pages.

To add a game, create a folder in `src/games/` whose entry file exports `game` (see `src/shared/game.ts`), then list it in `src/games/registry.ts`.

## Credits

Font: [Averia Serif Libre](https://fontsource.org/fonts/averia-serif-libre) (SIL Open Font License). 3D: [Three.js](https://threejs.org) (MIT). Physics: [Rapier](https://rapier.rs) (Apache 2.0). GIFs: [gifenc](https://github.com/mattdesl/gifenc) (MIT).
