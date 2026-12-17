# Gladiator Arena

Choose **Regular Battle** for a two-player duel or **Royal Rumble** for a free-for-all with two to four fighters. One computer runs the game, graphics and sound. Each paired phone has touch controls, health and a special cooldown display. Keyboard controls are available for P1 and P2.

## Install on Windows

1. Copy **Gladiator-Arena-Windows.zip** to the PC, select **Extract All** and open the extracted folder. Run **Install-GladiatorArena.ps1** using **Run with PowerShell**. Alternatively, open PowerShell in that folder and run `.\Install-GladiatorArena.ps1`.
2. Setup checks the package, installs a private Node.js runtime for x64 or ARM64 and checks that the game and controller server start. Edge, Chrome and Firefox are supported. If none is found, setup requests Firefox through WinGet. Add `-Offline` to disable that step. Use a browser with WebGL 2 and graphics acceleration.
3. Setup launches the game unless you pass `-NoLaunch`. Use the **Gladiator Arena** shortcut on your Desktop or Start menu to play again. Keep the game console open while playing and press **Ctrl+C** there to stop. For phones, use **Add controller** or **+ Phone** and allow the game on trusted private networks if Windows asks.

The same installer can read a ZIP directly. Place the separate matching script beside **Gladiator-Arena-Windows.zip** or use `.\Install-GladiatorArena.ps1 -PackagePath 'D:\Games\Gladiator-Arena-Windows.zip'`. Add `-VerifyOnly` to verify the package without installing it. The Windows package is separate from the Mac ZIP.

Setup uses `%LOCALAPPDATA%\Programs\Gladiator Arena`. It leaves system Node.js, the system PATH and firewall configuration unchanged. Stop the game before upgrading. To uninstall, remove the shortcuts and this installation folder. A browser installed separately remains available.

## Start on a Mac

1. Connect the computer and phones to the same trusted local network. A wired computer works if phones on Wi-Fi can reach it.
2. Double-click **Launch Gladiator Arena.command**. Keep its Terminal window open. The launcher requires Node.js 22 or newer. It opens the game in Chrome, falling back to the default browser.
3. Click a mode or press **1** or **2**. Click **Add controller** beside a duelist or **+ Phone** under a Rumble fighter. Scan the QR with the phone's camera and open the link in Safari on iOS or Samsung Internet or Chrome on Android. You can also type the address under the QR into the phone browser and enter the six-digit code.
4. Pair all the phones and choose any keyboard and CPU fighters first. Use the arrows on each phone to choose a fighter, then tap **Ready to fight**. When all connected players are ready, the game starts. You can also start from the computer.
5. Turn the phone sideways for two-thumb play. Hold a direction on the left and tap an attack on the right. Slide between controls, hold **Guard**, or skip a cinematic.
6. Tap **Pause** on a phone to **Resume**, start a **Rematch** with the current fighters, or **Change Character**. The last two options reset the score. Changing characters returns the paired phones to fighter selection. After a completed match, each paired player must confirm a rematch.

To stop the server press **Control-C** in its Terminal window. Reopen the launcher for the next session. Opening `gladiator-arena.html` directly still works for keyboard-only games.

## Connection and recovery

- Use one hosting game tab. Select a connected device in the desktop HUD to remove it. The phone's menu also has **Disconnect**.
- Each QR and six-digit code pairs a single phone with a specific player. They expire after two minutes, on successful pairing, or when the dialog closes.
- Keep the controller page in the foreground and the screen awake. Vibration and automatic wake lock are optional and depend on browser support. Portrait mode also works.
- If a live player's phone sleeps or loses connectivity, the game releases held buttons and pauses during action. Return to the same page within 45 seconds to reconnect, then tap **Resume**. For a fresh code in Rumble, select the player in the pause menu, remove the old connection if it is still reserved, then choose **+ Phone** for that player. The fight stays paused for live P3 or P4 phone seats until they reconnect.
- No app, account, internet service or port forwarding is required. The local controller uses unencrypted HTTP and WebSockets. Use a trusted network. The game and host controls are restricted to this computer.
- The game detects changes to the computer's network address. It keeps the desktop game running and refreshes an open QR automatically. Scan the new code after switching networks. An old screenshot, bookmark or previous phone tab can still point to a disconnected address.
- If the phone shows a blank page or a dropped connection, open the current address printed below the QR, including `http://` and the port. Check that both devices are on the same local network and that guest Wi-Fi isolation, a VPN or firewall is not blocking local connections. Allow local access for the game if prompted.

## Regular Battle

Before starting, use **Arena** above the fighters to preview the Colosseum, Blossom Temple in Japan, Frostfang Pass in the mountains or Sphinx Valley in Egypt. Drag the scene to look around. The selected arena stays in use through rematches and cinematics. Pause and choose **Change fighters** to switch. The playable span is 12 units, up from 7.5. Attack ranges and starting distance are unchanged.

## Royal Rumble

Acid Labs has a playable diameter of 24 units. Use **Fill with CPU** for solo play, or add phones to replace CPUs. Set an unwanted seat to **Off** for three or two fighters. P3 and P4 each need a paired phone when controlled by a person. The desktop **Modes** button returns to the mode menu. Switching to a duel releases P3 and P4.

Move toward any edge of the screen with the four arrows. Slide into a corner of the phone's direction pad to move diagonally. Hold the center to guard. Each fighter faces the nearest living opponent and keeps that target during a strike. Specials play in real time so everyone can keep fighting. The two-army war remains exclusive to Regular Battle.

**Last fighter standing** earns a cinematic finisher against the final eliminated opponent. The winner can tap one of three moves on their phone, press **1**, **2** or **3**, click a card, or use a standard gamepad's D-pad and bottom face button. The other phones show who is choosing. A CPU winner picks automatically. All 51 finishers are available across the 17 fighters. Use **P** to pause and **Space** to skip the cinematic.

The final knockout decides the winner. Even if the finisher destroys both characters, the last fighter standing keeps the victory. A simultaneous knockout that leaves no survivor during combat ends in a draw and skips the finisher.

| Royal Rumble action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | W A S D | Arrow keys |
| Guard | E | O |
| Wild attack | Space | I |
| Quick / Heavy / Special | F / G / H | J / K / L |

Press **Enter** to start and **P** to pause or resume. Use the computer to change the number of seats or CPU opponents before the match.

## Regular Battle keyboard

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move or choose fighter | A / D | ← / → |
| Guard | S | ↓ |
| Wild attack | W | ↑ |
| Quick attack | F | J |
| Heavy attack | G | K |
| Special | H | L |

Enter starts the duel. P pauses and resumes. Space skips a fight cinematic. M toggles sound and N toggles music.

For phone-only matches, click inside the game on the computer once to enable browser audio. Press **N** to mute just the music and hear each fighter's attack, impact and damage sounds. **Cinematics** lets you replay the 17 specials and 51 finishers with their timed effects.

## Combat and targeting

- **Jump** by holding Guard and tapping Heavy. Release Guard and steer in midair. Tap Quick for an aerial strike or Heavy to dive. In Regular Battle use S + G or ↓ + K. In Rumble use E + G or O + K.
- **Launch and slam** with Quick → Quick → Heavy → Quick → Heavy. Tap each button as the last hit lands. The first three hits lift both fighters, then the air strike sets up a downward slam. Blocked or missed strikes lose the early follow-up. Try F F G F G or J J K J K, or use the same moves on a phone. Pause for a reminder.

- **Dash** by tapping a direction twice within a quarter of a second. The phone pad and keyboard both support it. Rumble also supports diagonal dashes. Guard or start an attack to brake. The dash recharges in 0.63 seconds and leaves you vulnerable to hits.
- **Chain attacks** by pressing Heavy or Wild as a quick hit lands. A clean hit shortens recovery. A block or miss leaves the full recovery window. The hit counter tracks consecutive hits on the same opponent.
- **Perfect guard** by pressing Guard within 125 ms of an incoming regular strike. The guard arcs turn gold. Press Quick during the next quarter second for a faster counter, even while holding Guard. Holding Guard reduces damage from regular and special attacks. A perfect guard has a 540 ms cooldown.
- **Crosshairs** match each player's color. The small arrow points toward the attacker. The axes brighten in range, the gold arc fills during windup, and a shield or a flash marks a block or a hit. In Rumble, player numbers separate overlapping targets. Toggle them with the crosshair button beside the graphics preset.

These controls apply to Regular Battle and Royal Rumble. An army-versus-army war uses its own orders.

When a hit leaves the opponent at **15 HP or less**, combat pauses for the attacker to select a finisher. There is no time limit. Press **1**, **2** or **3**, click a card, or browse with A/D or the arrow keys and confirm with Enter. A standard browser gamepad can use the D-pad or left stick and the bottom face button (A or ×) for this menu. The gamepad bindings apply to the selection menu only.

On the attacking player's phone a full-screen **Choose your finisher** popup automatically replaces the controls. Tap one of the three moves. The other phone shows who is choosing. A reconnect restores the popup while the choice is pending. After updating the game, pair from the newly opened game window so both phones use the current controls.

## Graphics

The default **Ultra** preset adjusts mesh detail to frame time, with separate settings for duels and Rumble. Click the preset to cycle through **High**, **Fast**, **Max** and back to **Ultra**. Max locks the densest meshes and can run slower, especially with four players. Graphics settings leave hit timing, movement and damage unchanged.

Movement uses a 120 Hz simulation. The renderer interpolates between updates for smooth foot placement and camera tracking. A hit freeze, pause or cinematic uses the exact game pose. Diagonal movement in Rumble accelerates at the same rate as straight movement.

On supported GPUs, Ultra, High and Max render the scene with high dynamic range lighting and use the depth buffer for contact shadows and distant focus. The focus effect stays off in the overhead Rumble view. Fast and devices without floating-point color buffers use the direct renderer. The game generates fabric, skin, armor and sand textures locally.

**PNG** saves the scene at 1920 × 1080 without the HUD or crosshairs. Ultra uses its highest detail for the still. Shadow maps, massed troops, GLB exports and breakup effects use lighter meshes. GLB omits live effects such as wind-blown hair strands.

## Human Horde

Choose **Horde** on either roster. Click a class above your roster, tap it on your phone, or cycle with **W / S** for Player 1 and **↑ / ↓** for Player 2. Both players can choose the same class. **Classes lock when you start.** Rematch keeps them. To pick a different class, open Pause and choose **Change Character**.

### War controls

When both players pick Horde, press **Start war** for one continuous 50-on-50 battle. Each side starts on Attack. Both Attack and Defend stay active until you change the order. The wave meter fills as impact approaches.

| Order | Phone | Player 1 | Player 2 |
| --- | --- | --- | --- |
| Move the whole formation | Hold either Move arrow | A / D | ← / → |
| Attack | Attack | F | J |
| Defend | Defend | S | ↓ |
| Class special | Tap the named special | H | L |

Left and right follow the screen for both players. Release to stop. Front lines stop when they meet. Retreating far enough reduces incoming and outgoing melee damage by one casualty each. Ranged attacks and specials still reach their targets.

### Classes and specials

| Class | Strong against | Special | Extra casualties on hit | Against Defend |
| --- | --- | --- | --- | --- |
| Swordsmen | Cavalry, Animal Keepers | Catapult hurls flaming rocks | 6 | 3 |
| Archers | Swordsmen, Mages | Spear Catapult launches two giant spears | 8 | 4 |
| Cavalry | Archers, Mages | Stampede sends mounted troops through the opposing ranks | 6 | 3 |
| Mages | Swordsmen, Animal Keepers | Ice Storm lifts soldiers into a tornado of ice shards | 5 | 3 |
| Animal Keepers | Archers, Cavalry | Lion Rampage sends four lions in from the flanks | 6 | 3 |

Mages have 50 soldiers. Animal Keepers start with 46 humans and four lions, two on each flank. The other classes have 50 soldiers each. Each side can use its special once every three waves. A command after the launch window queues the special for the next wave. Both players can fire in the same wave.

Each class rotates through three attacks. A favorable matchup adds two casualties to an attack, and a disadvantage removes one. Each lost unit costs four HP. The last army with survivors wins. Mutual elimination is a draw. Wars have no finisher phase.

### Against a single fighter

A Horde fields 30 units in a duel. Animal Keepers field 26 people and four lions. Each class keeps Shield Bash, three finishers and its own five-second special. An unguarded special deals 28 HP.

| Class | Quick attack | Heavy attack |
| --- | --- | --- |
| Swordsmen | Rush · 10 HP | Archery · 20 HP |
| Archers | Quick Shot · 8 HP | Archery · 23 HP |
| Cavalry | Trample · 14 HP | Archery · 17 HP |
| Mages | Frost Bolt · 9 HP | Hail Barrage · 22 HP |
| Animal Keepers | Pack Rush · 12 HP | Archery · 19 HP |

## New gladiators

| Fighter | Quick | Heavy | Wild | Five-second special |
| --- | --- | --- | --- | --- |
| Mabel Hipbreaker | Walker | Slipper Kick | Yarn Bomb | Denture Toss |
| Angus Hellhorn | Punch | Horn Rush | Cowbell | Donkey Kick |
| Donny Frump | Limp Punch | Coke Toss | Hat Trick | Frump Funk |
| Astra Starfall | Royal Slap | Sparkle Ball | Starfall | Eye Candy |
| Faris Goldwire | Ring Dinger | Cigar Toss | Payday | Gold Standard |
| Duchess Nyx | Cat Scratch | Dead Mouse | Hairball | Claw & Order |
| Human Horde | Depends on class | Archery / Hail Barrage | Shield Bash | [Class special](#classes-and-specials) |
| Boston Blumpkin | Punch | Hammer Toss | Plunger | Ass Blast Express |
| Bodini Weenie | Pom Slap | Weenie Toss | Squeaky Turd | Piss Missile |
| Hell-Mo | Punch | Pet Rock | Booger Bomb | The Brown Note |
| Ru-Pole the Drag | Bitch Slap | Wig Toss | Mirror Ball | Vogue Cuts |
| Vex Vicecoil | Fang Strike | Fang Spray | Snake Eyes | Death Roll |
| Venus Vile | Head Whip | Fly Spit | Stink Spore | Thorn Skewer |

Choose **Cinematics** to replay any of the 68 character scenes or the opening duel.

- **Vex Vicecoil** tightens a coil until the rival bursts in Squeeze the Shit Out, spits out a skeleton in Boneless, Bitch! and melts the victim in Acid Reflux from Hell.
- **Venus Vile** uses a spine as dental floss in Feed Me, Asshole!, grows a grisly bouquet in Pushing Fucking Daisies and hatches a swarm in Holy Shit, They Hatch!
- **Bodini Weenie** drops a giant squeaky bone in Sit, Bitch!, swings a bag in Pick This Shit Up and catches the last bone in Fetch, Motherfucker!
- **Hell-Mo** has One, Two, Fuck You!, Cut the Crap and Jack in the Ass.
- **Ru-Pole the Drag** has Duck, Duck, Dismember, Heel, Bitch! and Sashay, Purée! Choose the third finisher to drop your rival into a crowned pink blender and raise a cocktail to the crowd.
- **Boston Blumpkin** turns into a green mutant in Porta Potty of Doom and melts his rival in The Pits of Hell. Crack of Doom ends with three seconds of silent white after the planet explodes. His special launches an unguarded opponent into the spectators.
- **Cinder** hatches two miniature versions of the defeated fighter in Eat, Shit, Hatch. Against Human Horde, each egg produces one soldier in the opposing team's colors.
- **Human Horde** raises a crowned, beating heart on its sword in Thirty to the Heart. Chain Gang Beatdown launches bones with each club strike and ends with a giant smiley stamp. Achilles Barbecue serves the charred opponent on a platter with a red apple in their mouth.

To preview these matchups, select Cinder, Boston, Human Horde, Bodini, Hell-Mo, Ru-Pole, Vex or Venus in either slot and pick a rival before opening **Cinematics**. If the featured fighter is missing, the preview uses Player 2 as the rival. With two Hordes selected, the Horde finisher previews use Brine because a live war has no finishers.

- **Nyx** chases a red dot and shreds her rival into ribbons in Chase That Damn Dot. Dust-Up, Bitch starts with a grooming break and erupts into a cartoon brawl. In Fan-Fucking-Tastic, her purple cannon sucks up half the screaming crowd, then launches all 810 spectators together. Her opponent evaporates on impact, leaving a steaming scorch mark.
- **Astra** gallops through six horn strikes in Get the Point, Asshole. Hoofed to Hell ends with two seconds in orbit. Lucky Charms, Bitch sweeps the stands with rainbow beams and ends with a voiced, captioned taunt.
- **Faris** fires from camelback in Hump Day Massacre, turns his rival into a skull-shaped smoke ring in Smoke This, Bitch, and showers the arena with cash in Rich Prick Hit & Run. Select a rival before replaying his first or third finisher to see that fighter in the scene.
- **Mabel** has Granny-Nado, Granny Crotch Shot and Hip Replacement, Asshole. The last one takes out both fighters and awards neither player a point.
- **Angus** has Bullshit, Steam Machine and Fat Nuts. Steam Machine lands ten stomps. In Fat Nuts he lassos the opponent and gallops on all fours for six laps in ten seconds.
- **Donny** has Donny Butt, Ballroom Donny and Tantrum. His light punch does 5 damage, his Coke can does 20, and his five-second special includes a two-second green cloud. The phone line in Tantrum uses an offline cartoon voice. The drop begins one second after the line ends.
- **Brine** has sharper animated Chompers on Wild. His burrowing Heavy also hits Angus low.

## Command line

Run `npm start` from this folder with Node.js 22 or newer. On other platforms open the printed desktop URL on the game computer. The default port is 8080. If occupied, the launcher picks an available port. The controller server selects a private IPv4 address and binds to it plus loopback. If there is no such address the game still supports keyboard play.

On a computer with several network adapters, set `ARENA_ADDRESS` to the computer's private IPv4 address on the phones' network. Set `ARENA_PORT` for a fixed port. For example, on macOS or Linux, substitute your own address in `ARENA_ADDRESS=192.168.1.42 ARENA_PORT=8081 npm start`.

The runtime libraries are bundled in `vendor/` with their licenses. No package installation is needed to play. Run `npm test` for pairing, input and connection tests. These start short-lived local servers and include a LAN test when a private interface is available. To refresh the bundled copies after a dependency change run `npm ci --ignore-scripts` followed by `npm run bundle`.

# Chaos-Fighters-1
