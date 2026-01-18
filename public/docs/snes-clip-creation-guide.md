# SNES Clip Creation Guide

Quick reference for reaching interesting gameplay moments using cheats, codes, and shortcuts. Use these with RetroArch + snes9x core to create save states for GameTok clips.

---

## RetroArch Quick Reference

| Action | Hotkey |
|--------|--------|
| Save State | F2 |
| Load State | F4 |
| State Slot + | F7 |
| State Slot - | F6 |
| Open Menu | F1 |
| Enable Cheats | Quick Menu → Cheats → Apply |

Save states are stored in: `RetroArch/states/[romname].state[slot]`

---

## 1. Super Mario World

### Level Select (No Cheats Needed)

**Star Road Warp Method:**
1. Complete Donut Plains 1 with the secret exit (key)
2. This unlocks the first Star Road warp
3. Star Road connects all worlds instantly

**Top Secret Area (Infinite Items):**
1. From Donut Ghost House, find the secret exit
2. Top Secret Area has 4 ? blocks with Yoshi, Cape, Fire Flower, Mushroom
3. Can re-enter infinitely - great for powering up before any clip

### Game Genie Codes

| Code | Effect |
|------|--------|
| `DD38-6DAD` | Start with 99 lives |
| `14B4-6F07` | Moon jump (hold B to float) |
| `DDC5-64DD` | Infinite lives |
| `C264-64D7` | Always have Cape |
| `C268-6DD7` | Always have Fire Flower |
| `DD6F-6DAD` | Start on Star Road |

### Pro Action Replay Codes

| Code | Effect |
|------|--------|
| `7E0DBF:XX` | Current world (00-08) |
| `7E13BF:09` | Unlock all levels |
| `7E0DC1:FF` | All switch palaces activated |
| `7E0DC2:FF` | All exits found (map reveals) |
| `7E0DB4:63` | 99 lives |

### Suggested Clip Moments

| Moment | How to Reach | Duration |
|--------|--------------|----------|
| Yoshi's Island 1 intro | New game, immediate | 15s |
| First Yoshi encounter | Yoshi's Island 2 start | 15s |
| Castle boss (Iggy) | World 1 castle | 15-30s |
| Cape flying section | Donut Plains (with cape) | 15s |
| Special World levels | Beat all Star Road | 15-30s |
| Bowser fight | Valley of Bowser 4 → castle | 30-60s |
| Chocolate Island autoscroll | Chocolate Island 3 | 15s |

---

## 2. The Legend of Zelda: A Link to the Past

### File Select Tricks

**Second Quest:** Complete the game once, file shows different icon and starts with more items.

### Game Genie Codes

| Code | Effect |
|------|--------|
| `AE8C-D4FA` | Start with all equipment |
| `6D86-D5FA` | Infinite magic |
| `AE6E-DF2A` | Infinite health |
| `AE6A-DF9A` | Infinite bombs |
| `AE6C-D46A` | Infinite arrows |
| `6DBA-D49A` | Walk through walls |

### Pro Action Replay Codes

| Code | Effect |
|------|--------|
| `7EF36F:FF` | All items |
| `7EF340:FF` | All swords |
| `7EF341:02` | Red shield |
| `7EF342:02` | Red mail |
| `7EF343:FF` | All gloves |
| `7EF344:01` | Flippers |
| `7EF345:01` | Moon Pearl |
| `7EF346:FF` | All boomerangs |
| `7EF34A:01` | Mushroom |
| `7EF34B:01` | Flute |
| `7EF353:01` | Magic Cape |
| `7EF354:01` | Cane of Byrna |
| `7EF355:01` | Hookshot |
| `7EF356:01` | Bombs (toggle) |
| `7EF359:01` | Fire Rod |
| `7EF35A:01` | Ice Rod |
| `7EF35B:01` | Bombos |
| `7EF35C:01` | Ether |
| `7EF35D:01` | Quake |
| `7EF357:01` | Magic Mirror |
| `7EF36B:07` | All crystals |
| `7EF37A:03` | All pendants |

**Warp to Dark World:**
| Code | Effect |
|------|--------|
| `7EF3CA:40` | Warp to Dark World (use Mirror to return) |

**Direct Location Warps (set 7EF3C4):**
| Value | Location |
|-------|----------|
| `00` | Light World - Hyrule Castle area |
| `03` | Light World - Kakariko Village |
| `40` | Dark World - Pyramid |
| `43` | Dark World - Village of Outcasts |

### Suggested Clip Moments

| Moment | How to Reach | Duration |
|--------|--------------|----------|
| Rain intro sequence | New game | 15-30s |
| Hyrule Castle escape | After Zelda rescue | 15s |
| Master Sword pull | Lost Woods (3 pendants) | 15s |
| Eastern Palace boss | First dungeon | 30s |
| Dark World transformation | Death Mountain warp | 15s |
| Agahnim fight | Hyrule Castle Tower | 30s |
| Ganon battle | Pyramid → final | 30-60s |
| Hookshot traversal | Any dungeon post-hookshot | 15s |

---

## 3. Super Metroid

### Debug Menu (Best Method)

**Enable Debug Mode:**
Pro Action Replay: `7E0914:09`

Once enabled, during gameplay:
- **L + R + Select + X:** Layer toggle
- **L + R + Select + A:** Item select screen
- **L + R + Select + Start:** Game complete (all items)

### Game Genie Codes

| Code | Effect |
|------|--------|
| `DD29-0564` | Infinite health |
| `DD2E-0F6D` | Infinite missiles |
| `DD2A-04A4` | Infinite super missiles |
| `DD20-046D` | Infinite power bombs |
| `4063-056D` | Moon jump |
| `DDCF-0D6F` | Infinite energy tanks |

### Pro Action Replay Codes

| Code | Effect |
|------|--------|
| `7E09C4:FF` | Max energy (high byte) |
| `7E09C6:FF` | Max reserve tanks |
| `7E09C8:E7` | Max missiles (231) |
| `7E09CC:32` | Max super missiles (50) |
| `7E09D0:32` | Max power bombs (50) |

**Equipment Toggles (7E09A4):**
| Bit | Item |
|-----|------|
| `01` | Varia Suit |
| `02` | Spring Ball |
| `04` | Morph Ball |
| `08` | Screw Attack |
| `20` | Gravity Suit |

**Beam Toggles (7E09A8):**
| Bit | Item |
|-----|------|
| `01` | Wave Beam |
| `02` | Ice Beam |
| `04` | Spazer |
| `08` | Plasma Beam |
| `10` | Charge Beam |

**All Items Equipped:**
```
7E09A4:2F (suits + abilities)
7E09A6:2F (same, equipped)
7E09A8:1F (all beams)
7E09AA:1F (beams equipped)
```

### Suggested Clip Moments

| Moment | How to Reach | Duration |
|--------|--------------|----------|
| Intro - Ceres Station | New game | 30s |
| Ridley fight (Ceres) | Ceres end | 15-30s |
| Crateria landing | After Ceres escape | 15s |
| Kraid boss fight | Brinstar depths | 30s |
| Phantoon boss fight | Wrecked Ship | 30s |
| Draygon boss fight | Maridia | 30s |
| Ridley boss fight | Lower Norfair | 30s |
| Mother Brain phase 1 | Tourian | 30s |
| Mother Brain phase 2 | Tourian (with baby Metroid) | 45-60s |
| Escape sequence | After Mother Brain | 30s |
| Shinespark traversal | Any long corridor | 15s |
| Morph ball bomb jump | Early Brinstar | 15s |

---

## 4. Street Fighter II Turbo

### No Cheats Needed!

Street Fighter II is ideal for clips because:
- Every character select leads directly to action
- Each round is 99 seconds max
- No progression required

### Game Genie Codes (Optional)

| Code | Effect |
|------|--------|
| `C964-CF07` | Player 1 infinite health |
| `C96B-CF67` | Player 2 infinite health |
| `DD31-37A7` | One hit kills |
| `3C34-1FA2` | Faster gameplay |

### Pro Action Replay Codes

| Code | Effect |
|------|--------|
| `7E0545:90` | Player 1 max health |
| `7E0845:90` | Player 2 max health |
| `7E0541:00` | P1 instant dizzy recovery |

### Same Character Mirror Match

At character select: highlight your character, hold L+R, press any button.

### Suggested Clip Moments

| Moment | How to Reach | Duration |
|--------|--------------|----------|
| Ryu vs Ken | Select immediately | 15s |
| Hadouken spam | Any Ryu/Ken match | 15s |
| Zangief pile driver | Select Zangief vs CPU | 15s |
| Chun-Li lightning kick | Select Chun-Li | 15s |
| Guile sonic boom | Select Guile | 15s |
| Blanka electric attack | Select Blanka | 15s |
| Dhalsim yoga fire | Select Dhalsim | 15s |
| E. Honda hundred hand slap | Select E. Honda | 15s |
| M. Bison final boss | Reach final boss | 30s |
| Bonus stage car smash | Between certain fights | 15s |

---

## 5. Donkey Kong Country

### Level Select Codes

**At File Select Screen:**

| Code | Effect |
|------|--------|
| `B A R R A L` | 50 lives |
| Down, Y, Down, Down, Y | Sound test |

**Erase Game + Access Secrets:**
Highlight "Erase Game" and press: B, A, R, R, A, L → enables extra options

### Game Genie Codes

| Code | Effect |
|------|--------|
| `DD36-07AD` | Infinite lives |
| `7E32-D468` | Infinite Diddy |
| `7E33-D768` | Infinite Donkey |
| `823B-0D6D` | Both Kongs always |
| `DD3F-0768` | Start with 99 lives |
| `6236-04AD` | Stay invincible after hit |

### Pro Action Replay Codes

| Code | Effect |
|------|--------|
| `7E0008:06` | Current world (0-5) |
| `7E08A9:63` | 99 lives |
| `7E08AD:01` | Diddy present |
| `7E08AE:01` | Donkey present |

**Warp to World:**
| Code | World |
|------|-------|
| `7E003E:00` | World 1 - Kongo Jungle |
| `7E003E:01` | World 2 - Monkey Mines |
| `7E003E:02` | World 3 - Vine Valley |
| `7E003E:03` | World 4 - Gorilla Glacier |
| `7E003E:04` | World 5 - Kremkroc Industries |
| `7E003E:05` | World 6 - Chimp Caverns |
| `7E003E:06` | Final Boss Area |

### Suggested Clip Moments

| Moment | How to Reach | Duration |
|--------|--------------|----------|
| Jungle Hijinxs start | New game | 15s |
| First animal buddy (Rambi) | Jungle Hijinxs | 15s |
| Mine Cart Carnage | World 2 | 15-30s |
| Snow Barrel Blast | World 4 | 15s |
| Underwater level (Coral Capers) | World 1 | 15s |
| Boss: Very Gnawty | End of World 1 | 30s |
| Boss: Master Necky | End of World 2 | 30s |
| Boss: Queen B | End of World 3 | 30s |
| Barrel Cannon sequence | Various levels | 15s |
| King K. Rool final boss | World 6 end | 30-60s |

---

## Workflow Summary

### Step 1: Setup RetroArch
1. Download RetroArch
2. Install **snes9x** core (Online Updater → Core Downloader)
3. Enable cheats: Settings → Core → Allow Cheats

### Step 2: Load Cheats
1. Load your ROM
2. Quick Menu (F1) → Cheats → Load Cheat File
3. Or manually add codes: Cheats → Add New Code

### Step 3: Reach Target Moment
1. Use codes above to skip/warp
2. Play to the interesting moment
3. Press F2 to save state

### Step 4: Organize Save States
```
states/
├── smw/
│   ├── smw-yoshi-intro.state
│   ├── smw-castle-boss.state
│   └── ...
├── zelda-alttp/
├── super-metroid/
├── sf2-turbo/
└── dkc/
```

### Step 5: Import to GameTok
Use the batch import CLI tool with your manifest.json.

---

## Additional Resources

- [RetroArch Documentation](https://docs.libretro.com/)
- [Game Genie Code Database](https://gamehacking.org/)
- [Action Replay Code Archive](https://www.angelfire.com/games5/parasyte/)
- [SNES ROM Hacking](https://www.romhacking.net/)
