# The World Falls Asleep: design notes

A game for people who want to sleep but don't feel sleepy. Most games try to hold attention. This one hands it back: everything in it gets darker, slower, quieter and simpler until there is nothing left to do.

It never claims to cure insomnia or to make anyone sleep. Lying awake in it is as good an ending as falling asleep.

**Contents:** [1 Game design](#1-game-design) · [2 Look](#2-look) · [3 Journey](#3-journey) · [4 How it is built](#4-how-it-is-built) · [5 Reusable parts](#5-reusable-parts) · [6 Evidence](#6-evidence) · [7 Testing](#7-testing) · [8 Roadmap](#8-roadmap)

## 1. Game design

### Rules we keep

- Nothing can be won, lost, missed, collected or finished.
- No clock, score, streak, count, progress bar, reward, notification or advert.
- Leaving is always one touch away and is never commented on.
- Doing nothing is a good way to play. Nobody is ever told they were inactive.
- Inactivity is never described as sleep, because we can't know.
- Words are few, gentle and optional. They never ask the player to try to sleep, since trying tends to keep people awake.

### Places in this version

| Place | What you can do | What happens if you don't |
|---|---|---|
| **The Last Lightkeeper** | Wander a village. Put out lanterns and mushrooms, close curtains and gates, let the fire burn down, tuck in five animals. Each makes the scene a little darker and quieter. | The village puts itself to bed. |
| **Museum of Forgotten Things** | Unrelated, ordinary objects appear one at a time. Picture each, then let it go. A tap lets it go sooner. | They fade by themselves, further and further apart. |
| **Lake of Nothingness** | Nothing. A boat floats under the moon. | The same. |

### The winding-down engine

One number, `depth`, says how far into the evening the world is. It is never shown.

| Depth (minutes) | Stage | What changes |
|---|---|---|
| 0–3 | exploring | Everything is there to touch |
| 3–6 | repeating | The village begins to settle by itself |
| 6–10 | easing | A boat is offered. Once left alone, the village fades into the lake |
| 10–15 | passive | Half the light, few details, slow movement |
| 15–20 | listening | Black screen, sound only |
| 20+ | dark | The voice stops too. Sound fades later, as the player chose |

- Depth moves at half speed while the player is touching things, at normal speed soon after, and 1.6 times as fast once they have let go for a minute.
- **It never goes past 10 while someone is still playing**, so nothing is taken from a person who is enjoying it.
- A touch in the dark offers three dim choices: a little light, sound on or off, leave.
- The stages can be changed in `EVENING` in `core/hush.ts`.

### Comfort settings

Brightness, nature, music and voice volumes, steady noise, narration, when the sound fades (10, 20, 45, 90 minutes or never), and holding a black screen open. They are saved on the device only.

## 2. Look

A page from an old European picture book, seen by lamplight.

- **Color:** midnight blue, muted forest green, dusty lavender, warm amber, charcoal. No pure white and no saturated color.
- **Shape:** everything leans a little. Outlines wobble and roofs sag, because nothing here is in a hurry to be perfect.
- **Paint:** flat washes with soft pools of darker and lighter pigment, a darker rim where paint would dry, and a little paper grain. All of it is drawn by code, so there are no image files or licenses.
- **Light:** amber means someone is still up. When the amber is gone, the moon is enough.
- **Movement:** drifting, swaying, breathing. Nothing blinks, bounces or pops.
- **Sound:** air, water, leaves and embers, with rare low tones that never form a tune. Every sound fades in.
- **Words:** short, plain and warm. "You may", never "you should".

## 3. Journey

```
Front door ── Only sound, screen off ───────────────┐
   │ Come in                                        │
"What is keeping you awake tonight?" (can be skipped)
   │                                                │
   ├─ My mind won't stop ........ Museum ───────────┤
   ├─ Restless body ............. Village ─► Lake ──┤
   ├─ Tired but not sleepy ...... Village ─► Lake ──┤
   ├─ I don't know, or skipped .. Village ─► Lake ──┤
   ├─ Anxious ................... Lake, with breath ┤
   └─ Something peaceful ........ Lake ─────────────┤
                                                    ▼
                                    Black screen, sound only
                                                    ▼
                                     Sound fades, then silence
```

- The answer is used once to choose a place and is not saved.
- A restless body gets a slow, passive body scan in the words. An anxious one gets moonlight that swells about six times a minute, to breathe along with or ignore. There is no breath-holding.
- Someone who has been there a long time and keeps waking the screen is told, once per waking, that getting up for a while and doing something quiet in dim light can help.
- Buttons are at the bottom, within reach of a thumb, and fade when not needed. All of it works with a keyboard and a screen reader.

## 4. How it is built

TypeScript, Canvas 2D and Web Audio inside the existing Game Box app. The brief suggested React and PixiJS. Neither is used: there are only a few screens, and a slow 2D scene doesn't need a graphics library, which saves download and battery.

```
core/hush.ts     the winding-down engine       core/things.ts   objects and their order
core/words.ts    everything the world says     core/comfort.ts  saved settings
render/          painting tools and the three places
audio/           live sound, the file for a dark phone, and the voice
world.ts         the visit: door, question, places, dark
sheet.ts         the comfort sheet
```

- **Battery:** drawing drops from 40 pictures a second to about 10 as the world slows, and stops when the screen is black.
- **Offline and private:** there is no server, account, tracking or AI. Narration uses only voices stored on the device, because some browsers send text to a server for the others.
- **Sound when the phone is locked:** live sound is often cut off then, so a 48-second seamless sound file, made on the device, takes over. Android and computers normally keep playing it. **iPhones may still stop it, especially when the app was added to the home screen** ([WebKit 198277](https://bugs.webkit.org/show_bug.cgi?id=198277), [WebKit 261554](https://bugs.webkit.org/show_bug.cgi?id=261554)). "Hold the black screen open" is there for those phones. iPhones also ignore volume changes to such a file, so there it ends rather than fades.

## 5. Reusable parts

| Part | Use it for |
|---|---|
| `Scene` (`render/scene.ts`) | A new place: `resize`, `draw`, `tap`, `mix`, and optionally `drag` and `next` (for keyboards and screen readers) |
| `Mood` from `Hush` | Light, motion, detail, sound and pauses, already wound down. A place only has to obey it |
| `Ambience` | Layers of rain, wind, water, leaves, fire and noise, set by each place's `mix` |
| `paint.ts` | Washes, wobbly outlines, glows, mist, hills, trees |
| `Shuffle` | Random order in which neighbors are never related and nothing returns soon |
| `Creature`, `paintThing` | Sleepy animals and painted objects |

To add a place: write a `Scene`, add its name to `Place` and its lines to `WORDS`, then build it in `World.build`.

## 6. Evidence

| Idea | Used in | Standing |
|---|---|---|
| Relaxation therapy | Body scan, slow pace | **Clinically supported, with limits.** Conditionally recommended as a single therapy for chronic insomnia by the [AASM guideline, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC7853203). That covers taught therapy, not this game |
| Getting up when awake and frustrated | The line shown after a long, wakeful evening | **Clinically supported.** Part of stimulus control, conditionally recommended in the same guideline |
| Not trying to sleep | The tone of every line | In keeping with CBT-I, which the guideline strongly recommends as a full program. This game is not CBT-I |
| Cognitive shuffling | Museum | **Experimental.** A [small conference study, 2016](https://summit.sfu.ca/_flysystem/fedora/sfu_migrate/16196/Handout-Beaudoin%2C%20Digdon%20et%20al%20SLEEP-2016%20SDI%20Poster.pdf) saw improvement over time but was too small to compare groups well, and its author has a commercial interest |
| Slow breathing | Lake, when anxious | **Experimental for sleep.** A [pilot with 20 people](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7198497/) found no significant change in time to fall asleep |
| Steady noise | Off by default | **Uncertain.** A [2021 review](https://pubmed.ncbi.nlm.nih.gov/33007706/) rated the evidence very low quality and noted that noise might also harm sleep or hearing |
| Winding down the game itself | Everywhere | **Our own idea, untested** |

Using a phone in bed is itself a doubtful habit for sleep. That is why the game dims from the first minute, can start with the screen off, and suggests leaving the bed instead of playing on.

## 7. Testing

**Done by machine:** pacing, never winding down past an active player, long gaps while locked, object order, wording (no pressing or promising), breathing speed and sound files (`tests/world-asleep.test.ts`). Checked in a browser on a computer: the whole evening sped up, the dark screen, waking, hand-over of sound, fading, sudden changes in loudness, reduced motion, sizes, and offline use.

**Still needed on real phones:** sound with the phone locked on iPhone and Android, battery over an hour, how dark the darkest screens look in a dark room, and how everything sounds to a person.

**Usability (5 to 8 people, daytime, dim room):** can they come in, change the brightness, leave, and reach sound-only without help? Does anyone look for a goal, or feel hurried?

**Relaxation (10 to 20 adults, at home, two weeks):** alternate nights with and without the game. In the *morning*, never at bedtime, ask how settled they felt before sleep (1 to 7), whether the game felt like a task, and whether they would rather not have used it. Stop for anyone whose sleep gets worse. This can show whether it is pleasant, not whether it treats insomnia.

**What would count as success:** people stop touching it early, few feel they have to finish something, and they don't stay up for it. Time spent is not a goal. The app collects none of this. Any future measure must be opt-in, stay on the device, and never appear at night.

## 8. Roadmap

1. **Listen and look on real phones**, then tune loudness, darkness and the lock-screen behavior.
2. **Sleeping Forest:** muscle relaxation and a fuller body scan, with a way to skip any part of the body.
3. **Jellyfish Sanctuary:** slow breathing that can be followed or ignored.
4. **Infinite Sand Garden:** patterns in sand that wind smooths away.
5. **Train to Nowhere** and **Librarian of Dreams:** a window with passing night, and stories that lose their thread.
6. A recorded human voice, more animals and objects, and other languages.
7. A small study, run with someone qualified in sleep medicine, before saying anything about sleep benefits.

The world does not need you to finish anything. It will be here tomorrow.
