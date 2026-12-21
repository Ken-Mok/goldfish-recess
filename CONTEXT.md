# Goldfish Recess

**Seat** is one of four player slots. The classmates are 阿柑, 小雪球, 波仔 and 紫薯. The seat determines colour and starting position. Each device controls one seat. Solo players can choose a classmate before the first round. A computer plays each unclaimed seat.

**Title screen** is the starting point for public links, the public QR code and copied invitations. A copied invitation shows its room code on **連機對戰** and waits for the player to select that button. Reloading a joined seat in its original tab can resume play automatically.

**Solo play** pairs one person with three computer classmates in all 18 mini-games. **一個人玩** opens the character, difficulty and party settings. **自由練習** lets that person select and repeat one game without adding a party to the record book. Both work offline.

**Floating controller** is the set of touch controls for the player using a phone. Eleven boards, including the beach, have a 360° joystick. The shared sky accepts left, right and down. A harder push reaches the same top speed as a key. Other games use separate round buttons for choices, beats or actions. Turning and acting at the same time use independent touches.

**Personal view** shows the player using this device, whether playing solo or in a room. A gold **你** identifies the viewer's seat and score. When players overlap, each device draws its own classmate in front. On the pool board the label stays below the gun. On phones the strip below the field shows round position and an action cue based on the current board. **手掣調位** swaps thumb positions on this device while preserving left and right directions and answer order. None of these display preferences change the room, controls sent to it or scoring.

**Room** is a temporary online party for two to four people on separate devices. The six-character code and the invitation URL refer to the same room. A room has a host. Only its host can select games, start a party and move to the next round. Leaving the room passes those duties to another connected player.

**WebRTC 直連** is the default room mode on supported browsers. The host runs the game on their device. Each guest exchanges controls and board updates directly with that host. Vercel arranges connections and keeps the party, seats and stars together. Everyone needs a working link to the host before play starts.

**Vercel 伺服器** is the other room mode. Vercel runs the game and exchanges controls and boards with each device. If direct links fail, the host can choose this mode in the lobby or before a round. Everyone keeps the same code, seats and stars. Creating another room starts with the default choice again.

**Room QR code** is a direct invitation displayed in the lobby. Opening it requests a free seat immediately. An enlarged code shows the connected player count and any reserved seats. A full, expired or active room cannot accept another player. A scan carries only the public room code.

**Computer difficulty** changes how quickly and accurately computer classmates react. The levels are 輕鬆, 普通 and 高手. Each level uses the same human controls and scoring rules. Easy opponents never start optional tricks. They still try to score and pass the bomb.

**Party** is a shuffled series of 3, 5, 9, 15 or 18 distinct mini-games. An 18-round party uses every game. Shorter parties draw from the same pool. An online host can also select a specific game for a one-round party. Every connected person presses Ready before each countdown.

**Round** is one mini-game from the start signal to the result. Each seat starts at zero points. Most rounds end after a fixed duration. The memory round ends after five sets. A bomb round ends after its eighth explosion. A local pause freezes play. In an online room the host device or Vercel runs one shared clock, applies each seat's controls and calculates scores. The room server awards stars once per completed round.

**Comedy quiz** is a practice, selected room or shuffled party round with ten questions sampled without replacement from its own bank. 爆笑中文版, 爆笑英文版 and 爆笑常識版 each have 100 questions and use separate personal bests under `quizZh`, `quizEn` and `quizFacts`. The English edition gives the clues and choices in English and explains the wordplay in Cantonese. The Facts edition gives the sourced answer before a Cantonese gag. Choices stay sealed until everyone answers or time expires. The reveal shows the correct card, each seat's choice or timeout, gains, bonuses and streaks. A sole correct seat gets a spotlight. Four wrong picks and four timeouts get different reactions. The host can select any quiz as a one-game room party on either transport.

**Trick** is an action directed at a rival. The beach has its own rules. Ordinarily the highest-scoring available rival is targeted, with ties resolved clockwise. A splash can target only boats within reach and a chest shake gives priority to players opening boxes. Attacks take 4.5 seconds to recharge. A target gets 0.9 seconds to react and 2.2 seconds of protection after a response or hit. Tap the red **擋** button to defend even while recharging. The pie requires a sidestep. A jumper can also clear a rolling ball. A fast submission can beat the chalk. The [play guide](README.md#mini-games) lists each effect.

**Beach** is a two-dimensional playfield in 搶灘執貝殼. Players walk toward the water with Up and inland with Down. Contact is measured at the feet. A pink shell is worth one point and a gold shell three. Equally close players share the same full shell award. A loose ball goes to one player, with a seeded draw for a tie. Action throws it at the nearest available opponent's position. The red circle stays fixed for 40 ticks while the ball travels. A hit pushes the target and stuns them for 0.78 seconds. With empty hands, action pushes nearby players with bubbles once every 2.6 seconds.

**Tide** is the random surge of water on the beach. A 1.5-second warning shows a red line at the furthest reach. Move below the line to stay safe. A player touched by the moving edge is swept out to sea and returned to the dry sand over 2.4 seconds. A swimmer cannot move, collect, attack or be hit. The player keeps the ball and points. The receding wave uncovers fresh shells.

**Shared field** is a board with four seats moving in the same coordinate system. Positions use a 384 by 216 play area. The simulation limits diagonal speed, resolves collisions and gives a contested item to the closest eligible player. An exact tie for a single item uses the round's seeded random stream. Beach shells retain their shared awards. Each player can pass a regular flight ring or clear a hurdle once.

**Glide** is the natural descent in 紙飛機穿雲. Each new press of 飛高 adds one climb. Steering up has no effect. Holding down adds extra dive speed until release. A lightning bolt increases steering speed and this extra dive speed for three seconds. An unblocked 番薯 halves both for two seconds, including during a boost. Climb and gravity stay the same for human and computer pilots.

**Traffic lights** control a 28-second race with four complete green intervals of 3 to 5.4 seconds each. Run and sprint on green or yellow. A normal coin gives one point and a large coin gives three. In solo play, a mouse can drag the stick while Space sprints. The phone button is 衝刺. Moving into red costs three points. Holding the same movement costs once. Small changes of angle are allowed, while turning 90 degrees or more, moving again after release or sprinting on red costs another three, down to zero. Only the simulation knows future switches.

**Possession** in basketball means holding one of two balls. A ball on the ground or in flight also counts towards the two. A new holder gets 0.55 seconds of protection from steals. Charging slows movement. Only releasing a charged shot launches the ball. If two players attempt to steal from one holder on the same tick, the closer one wins. Everyone can race to the rebound.

Everyone sees the target and charge above each ball holder, the shot in flight and the points earned. During the 0.79-second cooldown, only the shooter's device receives the previous target, power and target width for the phone meter. Empty hands show no upcoming target. The full target list stays with the simulation.

**Food ticket** shows all pending items on each of the four kitchen orders. A checkmark replaces each collected item. The cursor highlights what to collect next. An unblocked 加單 adds a bun if the ticket has fewer than five items. At the end of the row, the green counter lights up for that player. The full menu and delivery count stay with the simulation.

**Chest** is a shared prize that takes 1.3 seconds to open. Only one person can work on it at once. Releasing, leaving or getting shaken resets progress. A skull warns of a decoy before completion. Unrevealed decoy identities stay with the simulation.

**Current** is a green arrow on the shared river. A ripple gives 44 ticks of warning. The first steering boat in range earns five points and a 1.5-second speed boost. A boat that arrived during the ripple can wait in place for the current. Each boat can earn one point for each side of a left-right stroke pair at the start and after taking a current. Holding one direction through a current counts as a single stroke. Rocks and unblocked splashes cancel boosts.

**Cast** connects an angler on the wooden walk to a nearby fish shadow. A school stays for 3.4 seconds. Several lines can share a fish. The first successful reel during its 0.8-second bite wins, with a seeded draw for simultaneous reels. Early, late and out-of-range lines lose that chance. The next bite time stays with the simulation.

**Sealed choice** keeps the selected button and any correctness feedback private until everyone is locked out. 黑板記憶王 has five sets of 3, 4, 5, 5 and 6 prompts. Each player sees one pattern. During each prompt the room sends each device only its own current symbol and note. During entry it shows accepted tap counts. The reveal shows all rows and grades them together. Two seats share at most one matching position per set. A correct symbol is worth one point, plus two for a perfect set. The reveal lasts 1.35 to 1.85 seconds once all answers arrive or time expires. 心算鬥大細 locks each seat's first choice. Pranks affecting answers settle at reveal.

**Bomb** is the object players pass around in 炸彈傳傳傳. The holder moves 25% faster than any other runner until release. The nearest eligible rival within 56 field units is the target. The former holder is protected for 40 ticks after delivery. After a short grace period, each simulation step draws a fresh explosion chance from the game's random stream. This stream is independent of computer decisions. Nobody receives a future blast time. A pass takes 0.4 seconds. The thrower remains responsible until the catch and gets one point only on delivery. A shield blocks a pass. An explosion rewards each other player with two points.

**Stars** are the party score. A seat receives four stars minus the number of seats with a strictly higher round score. Scores of 10, 8, 8 and 5 therefore earn 4, 3, 3 and 1 stars. The highest total wins. All tied winners receive the same place.

**Rejoining** uses a private key kept in the same tab. A connection loss reserves the seat for 45 seconds. During play a lost guest releases all controls immediately. In either room mode a computer takes over after a 1.5-second absence. Rejoining before takeover keeps the round unassisted. Direct play continues across routine socket renewals and brief signaling interruptions. If the host leaves, reloads or stays disconnected for 18 seconds, the remaining players return to the instructions for the unfinished game. Earlier stars carry over. An explicit departure gives up the seat. New players can only join between parties. A room expires after 20 minutes without party activity.

**Record book** stores this player's best score in each mini-game, completed parties and wins. Solo records belong to 1P. Online records belong to the seat assigned to this device. Computer-assisted rounds and wins are excluded from personal records.
