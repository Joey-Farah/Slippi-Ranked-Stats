## What's New in v1.17.0

### 📊 More accurate grades

- **Edgeguards and recoveries are counted correctly.** Landing on the stage no longer counts as a
  short trip offstage, and long recoveries (like a Peach or Puff floating back) are no longer cut
  off partway through.
- **Grades are compared against fresh benchmarks** from over 6 million games, rebuilt with the
  same fixes. Your existing grades update automatically. Most sets keep their letter.

Data from Lunar Melee (lunarmelee.com).

---

## What's New in v1.16.1

### 🛠️ Fixes

- The input viewer on the stream overlay now always shows **your** controller. In some online
  matches it showed your opponent's inputs instead.
- An unranked or direct session no longer gets cleared during a game after a long break in the
  menus.

---

## What's New in v1.16.0

### 🔀 Switch between your connect codes

If you've added more than one connect code, you can now click a code in the sidebar to see just
that account's stats. Its rating and live session come along with it. Pick **All codes** to see
everything combined, as before. You no longer need to remove and re-add codes to switch.

In **All codes**, the rating and live session follow the code you played on most recently.

### 🛠️ Fix

Games from your other connect codes no longer drop out of your stats after you play a live game.

---

## What's New in v1.15.1

### 🪪 Opponent card stays up after the match

When a set or unranked session ends, the opponent card on the Live Session tab now stays on
screen, labelled **Last Played**, until your next match starts. Before, it disappeared as soon
as the set ended.

---

## What's New in v1.15.0

### 👀 Live Session is easier to read at a glance

The Now Playing card is bigger and easier to read from across the desk. Your opponent's tag,
connect code, rank and Rating are now large, and they grow with the window, so a second-monitor
setup gets the biggest text. Scouting notes on the Live Session tab are bigger too.

### ⇄ Notes on either side

A new button in the session bar moves your scouting notes to the left or right of the match
card. The app remembers your choice.

---

## What's New in v1.14.1

### 🎮 Input viewer fixed in newer OBS

On recent versions of OBS, the controller input viewer showed in the app's preview but stayed
blank on stream. It works again, with the same Local file setup — nothing to change in OBS.

---

## What's New in v1.14.0

### 📊 Grades benchmarked against far more games

Grades are now measured against about **2.9 million games**. Alongside
Platinum+ ranked play, the benchmarks now include tournament and netplay replays. Games on
non-legal stages are left out. Every character matchup now has its own baseline.

Your grades will be recalculated the first time you open the app. Most stay the same; some
move a little.

Data from Lunar Melee (lunarmelee.com).

### 🏳️ Quit-outs in unranked and direct

Leaving a game in the first 30 seconds still counts as no result. After that, it counts as a
loss for whoever quit, so someone leaving just before they lose no longer erases the game.

### 📈 Chart hover fix

Hovering the Rating and Rolling Win Rate charts now highlights the point under your cursor,
at any zoom level.

---

## What's New in v1.13.1

Includes everything from v1.13.0, which came out just before this one — see below.

### 🔑 Fewer Discord reconnects

If you have Premium through Patreon or Ko-fi, the app quietly renews your Discord login about
once a week. If Discord was busy or your internet dropped at that moment, the app could sign
you out and ask you to connect Discord again. Now it keeps you signed in and tries again later.

## What's New in v1.13.0

### 💳 Get Premium with a card

You can now get Premium for **$5/month** by card, right from the app. Click **Get Premium**
on any Premium tab or in the sidebar, enter your email and the code it sends you, and pay on
Stripe's checkout page. Premium switches on by itself once the payment goes through. No
Discord needed.

The sidebar shows your subscription, with **Manage** to cancel or change your card, and
**Sign out**. A card subscription works on one computer at a time; signing in on another one
moves it there.

Patreon and Ko-fi still work exactly as before.

### 🎥 Overlay fixes

- **The overlay always fits its OBS source.** Bigger input viewer sizes, and some layouts,
  could spill past the edge and get cut off. The overlay now shrinks to fit instead.
- **Per-game grades show in every mode**, ranked games included, and they stay up until the
  next one replaces them. They now appear below the opponent line instead of covering it.

---

## What's New in v1.12.3

Includes everything from v1.12.2, which went out a few days ago — see below.

### 🎮 Controller inputs now work on any Melee build

The input viewer only appeared on a standard Melee ISO. On anything else — a training-mode
build, or any modded ISO — it stayed blank, whichever style you had picked.

It works on all of them now, analog and box styles alike.

If you use a box controller it also shows your inputs with **no game running at all** — the
overlay reads your controller directly over USB, so it works sitting in the menu, or with
Dolphin closed entirely. Handy for warming up.

## What's New in v1.12.2

### 📊 Unranked & Direct grading now matches Ranked

The Unranked & Direct view has the same **History** and **By Matchup** split the Ranked view
does. By Matchup averages your grade for each character pairing, so you can see which matchups
you're actually playing well.

It counts games rather than sets — one unranked match covers the whole connection, so there's
no set to score.

### 👆 Grade breakdowns are easier to find

Clicking a row opens its full per-stat breakdown. That wasn't obvious before — the arrow was
small and grey. It's a proper button now, and there's a line above each list saying what
clicking does.

### 🔧 Also in this release

- The L and R labels on the overlay's box controller no longer have an underline under them.
- The Z button has a little more room inside its border.

---

## What's New in v1.12.1

Includes everything from v1.12.0, which went out earlier today — see below.

### 🎮 Grades for friendlies on the stream overlay

Unranked and direct games already got a grade in the app. Now they show on the overlay too, right after each game, the same way a ranked set's grade does.

It says **GAME GRADE** rather than SET, shows your running game count, and holds for about 20 seconds before going back to the opponent line. A game that ended in a quit-out shows **NO RESULT** instead of a win or a loss.

There's a separate **Post-game grade** toggle for it, so you can have ranked grades on stream without friendly grades — they come up a lot more often.

### 📈 Grade distribution for friendlies

The Unranked & Direct view now has the same summary the Ranked view does: how many of each
letter you've got, the spread, and your overall average. It counts games rather than sets,
and follows whatever filters you've set.

## What's New in v1.12.0

### 📊 Grades for your unranked and direct games

The Grading tab now has two views: **Ranked** and **Unranked & Direct**.

Ranked is unchanged. The new side grades your friendlies — every unranked and direct game you've played, not just the ones from this session.

Press **Grade** once and it reads through your replays and stores the results. It takes a while the first time and you can stop and come back to it; it picks up where it left off. After that it's instant, and future grading updates won't need to read your replays again.

The same filters, sorting and opponent search from the ranked view work here too, plus a filter for games that ended with no result.

Ranked rows now show your Neutral, Punish and Defense letters next to the overall grade.

### 🎮 Controller inputs on the stream overlay

New **Controller inputs** toggle under "Show on overlay". It shows what you're pressing, live.

Three styles:
- **Analog** — a GameCube controller
- **Digital** — a box / B0XX layout
- **20XX** — the flat block style

Plus four sizes. It's off by default, since it needs Melee running.

If you use a box controller, plug it in and the overlay reads it directly, so modifier buttons show correctly even when you press one on its own. Other controllers work too — those read from the game.

One thing to know: the input display reads your controller over USB, and only one program can do that at a time. If you already run a separate input viewer, close it and this one will connect.

Windows only for now.

### 🔧 Also in this release

- The overlay no longer shifts when a set result or grade appears.
- Trigger and shoulder buttons are easier to read on the overlay.

---

## What's New in v1.11.0

Includes everything from v1.10.0, which went out earlier today.

### 🎯 Grades for every game, not just ranked sets

Unranked and direct games now get a grade. The Live Session tab shows a letter next to each game as you play, plus a card for the game you just finished with your best category on a win and your weakest on a loss — the same thing a completed ranked set shows.

Grading per game is what made this possible. In friendlies there's no "set" to grade: one connection with someone can run 50 games.

A couple of details:
- Games shorter than 45 seconds that ended in a quit-out aren't graded — there isn't enough in them to measure.
- Unranked and direct grades don't include the win bonus that ranked grades get. Friendlies are practice.

### 🚪 Quit-outs no longer count as wins in friendlies

Quitting out of an unranked or direct game usually just means going back to character select. It was being counted as a forfeit win, so a 2–2 session could show as 4–2.

Those games now count as neither a win nor a loss, in your session record, your all-time record against someone, and the Unranked & Direct Stats tab. Ranked is unchanged — a quit-out there is a real forfeit.

### ⏱️ A clock for unranked and direct sessions

Unranked and direct runs have no end, so there was no way to tell how long you'd been playing someone. There's now a running clock on the Live Session tab. Ranked doesn't have one — a ranked set is three games and ends on its own.

Stepping away and coming back keeps the clock running.

---

## From v1.10.0

### 📊 Rebuilt grading benchmarks

Your grades are percentiles — your stats compared against a pool of real ranked games. Five measuring errors were found in how that pool was built, so it's been rebuilt from a fresh scan of 2.1 million games.

The main one: Damage per Opening counted the opponent's last stock twice in games you won, which made winning look worse than it was. Also fixed: kills and deaths were dropped for one player in games not on ports 1 and 2, Ice Climbers stats were read from the wrong frames after Nana died, games where nobody lost a stock were left out of stock duration, and tech chase stopped a frame early.

**What changes for you:** Punish scores go up, roughly 4 points on average. Neutral and Defense stay about the same. Grades update automatically the first time you open the app.

Three smaller fixes went into the app's own stat tracking: anything starting during the pre-game countdown was scored as a failure, respawn defense counted a late hit as a failure, and an Ice Climbers death with no respawn was missed.

### 🔍 Drag across the rating chart to zoom

Drag sideways across the Rating Over Time chart to zoom into that stretch. The rating axis rescales to fit. A **Reset zoom** button puts it back.

### 📅 Longer date ranges

The sidebar date filter adds **180 days, 1 year and 2 years**, and the rating chart now follows it — previously it always showed your whole history.

### 🗂️ Moving your replays no longer loses your grades

The app remembered the exact path of every replay, so reorganising your replays folder meant it lost track of them, and grades for those sets disappeared the next time grading changed. It now finds a replay that has moved. **If this happened to you, those grades come back on their own.**

### 🎛️ Live Session tidy-up

Session figures at the top of the Live Session tab now have labels above their values instead of running together on one line.

---

## What's New in v1.9.0

### 🗒️ Notes on your opponents and your matchups

You can now keep short notes for yourself about the people you play and the matchups you struggle with — and they come up on their own when you run into that person again.

There are two kinds. **Player notes** are about a specific person, tied to their connect code ("always techs in place off the top platform"). **Matchup notes** are about a character pairing and run in one direction, because your Fox against a Marth is a different problem from your Marth against a Fox. A matchup note can also be set to "any character", for things that are true about the opposing character no matter who you pick.

During a match, both show up on the **Live Session** tab right under the NOW PLAYING card, alongside a box to jot a new one down. Since the app already identifies your opponent at the moment a game starts, your notes on them are on screen before the match is. They stay up after the set ends too — right after playing someone is usually when you actually think of something worth writing.

There's also a new **Notes** tab for reading back through everything, searching it, and writing notes ahead of time for someone you haven't queued into yet.

Notes are never shown on the stream overlay. They're a scouting report on the person you're playing, and putting that on stream would hand it straight to them.

**One thing worth knowing:** Slippi doesn't reveal who you've matched with until the game actually starts, so notes can't appear during stage striking on their own. Their tag is on your screen at that point though, so the Live Session tab has a **Look up a player** box — type a couple of characters of their code or name and your notes on them come straight up.

### 📊 A fairer Lead Maintenance score

Lead Maintenance was broken, and badly. It scored you on the size of the lead you'd *had* rather than on how much of it you gave back — so the more dominant your win, the worse you did. Winning a game without dropping a single stock scored **58 out of 100**, and that was the highest the stat could go. Nobody had ever scored above it.

It now measures what it's supposed to: the most of a lead you ever handed back. Never surrender any of it and that's full marks, however large the lead was. Give some back and you're scored on how far you slipped, with bigger collapses penalised harder.

Taking your opponent's last stock also no longer counts as "taking the lead" — winning a game you trailed the whole way is a comeback, not a lead you maintained, and the stat now stays out of it.

**Comeback Rate had the same problem in reverse.** It was giving you credit for how deep a hole you'd been in even when you hadn't climbed out of any of it — so getting four-stocked scored *better* than losing a close one. It now measures how much of the deficit you actually erased: recover none of it and that's zero, claw your way back and win from three stocks down and that's full marks.

**Your existing set grades will recalculate automatically** when you open the app.

### 🖥️ A tidier Live Session tab

The Live Session tab had grown to the point where it was mostly empty space that you still had to scroll through. Session figures — sets, win rate, Rating — are now a single compact strip across the top instead of a row of tall cards at the bottom, and the live match and your notes sit side by side rather than stacked.

The **Rolling 20-Set Win Rate** chart has moved to the **Rating History** tab, where it sits under your Rating line. It's an all-time trend across every set you've played rather than a live-session number, and the two read much better together.

### 🔍 Zooming and resizing feel right now

Ctrl + and Ctrl − used to scale the app like an image — text went soft, the layout never adapted, and charts didn't re-fit. It now properly re-lays out the page, so text stays sharp and the app genuinely uses the space at any zoom level. Your zoom setting is also remembered between launches.

Dragging the window to resize is smoother too — charts were redrawing far more often than they needed to.

The tab bar no longer runs off the edge of a smaller window. With eight tabs it could push **Notes** out of sight entirely on a laptop screen; it now scrolls, with arrows appearing at the edges whenever there are more tabs to reach.

### 📈 The 20-snapshot average is now optional

The dashed average line on the Rating History chart can be switched off with the **20-snap avg** button, if you'd rather see your Rating line on its own. The setting sticks.

---

## What's New in v1.8.14

### 🎮 See who you're really up against

The NOW PLAYING card on the Live Session tab now shows your opponent's **ranked record this season** — wins, losses and win rate — right under their rank and Rating.

Underneath it, you'll also see **how they finished their last season**: the rank they ended on, their final Rating, and their record for that season.

Together these give you a much better read on someone than a single Rating number can. Someone sitting at Gold with a 4–1 record who finished last season at Grandmaster is a very different opponent from a Gold player who has been there all year — and now you can see that before the set starts, not after it.

A couple of details worth knowing:
- The season shown is the last season that player actually competed in, which is why it's labelled with the season's name. For someone coming back after time away, that might be a few seasons back.
- Players who haven't played ranked yet this season are shown as such, rather than as an empty 0–0 record.

None of this costs an extra lookup — the app was already fetching this information to show their rank, and was throwing the rest away.

### ⚡ Your opponent shows up almost instantly now

v1.8.13 made the opponent appear at the *start* of a game rather than the end, but there was still a stubborn couple of seconds before they turned up. That turned out to be the app's replay-folder watcher, which was batching up filesystem changes for two full seconds before passing them on — so the app simply wasn't being told a game had started until two seconds in.

That batching window is now 100ms, and the app retries much faster while Slippi is still writing the file. Your opponent's tag, character and connect code should now appear within a fraction of a second of the game starting, with their rank and Rating following as soon as their profile loads.

### 📈 Net Rating for past sessions

The Ranked Sessions tab now shows the **net Rating you gained or lost** across a session — as a card in the session summary, and next to each session in the list so you can scan down and see how your nights actually went.

This only appears for sessions the app can account for exactly: it needs a Rating reading from before your first set and after your last, with nothing else in between. Sessions from before the app started recording your Rating won't show it, and neither will ones where the numbers don't line up precisely — rather than show you a figure that's approximately right, it shows nothing.

### 🎖️ Unranked players are no longer shown with a rank

Slippi starts everyone at a 1100 Rating, which happens to fall inside Silver I — so a player who hadn't yet completed their placement sets was being displayed as a genuine Silver I player, rank medal and all. They're now correctly shown as **Unranked** until they've placed, with the placeholder Rating hidden rather than presented as a real number.

This applies wherever a rank is shown: your opponent on the Live Session tab, their last-season line, your own rank in the sidebar and header, and the OBS overlay.

### 🗺️ Correct stage names, and stage-aware statistics

*(These were finished a little while ago and have been waiting for a release to ride along with.)*

- **Stage names were wrong for every stage outside the tournament-legal six.** Big Blue was labelled "Mushroom Kingdom II", Corneria was labelled "Hyrule Temple", and around a dozen more were wrong or missing entirely. This was invisible until the app started reading direct-connect replays, since ranked and unranked only ever produce the six legal stages. All 30-odd stages are now named correctly.
- **Games on non-legal stages no longer count toward your statistics or your grades.** Set grading compares you against a benchmark built entirely from legal-stage ranked play, so scoring a Big Blue game against it measures the stage, not you. Those games are still recorded and still show up in your NOW PLAYING game list — they're just kept out of the aggregate numbers.

### 📜 The Live Session game list scrolls through the whole match

An unranked or direct-connect session shares a single match with your opponent for as long as you keep playing, so the list used to cut off at the latest 10 games. It now shows **every** game, in a scrolling list that grows to fit your window and follows the newest game as it lands — unless you've scrolled up to read older ones, in which case it stays where you put it.

---

## What's New in v1.8.13

### 🎮 Live session tracking now works in unranked and direct connect

The Live Session tab and the OBS overlay used to go blank the moment you left ranked. Now they follow your unranked and direct-connect games too — you'll see who you're playing, their tag, connect code, rank, Rating and season record, exactly as you do in ranked.

The one thing that works differently is the score. Ranked has real sets (first to 2), but in unranked and direct you just keep playing the same person until someone leaves — so instead of a set score, you get a running game count that climbs for as long as you stay with them. Play someone for two hours and it'll read 14–9. You also get your all-time record against that player, counted in games.

Your Rating is never touched by any of this. Grades, set results and Rating changes still come only from real ranked sets, so friendlies can't move numbers they have no business moving.

### ⚡ Your opponent now appears as soon as the game starts

Previously the opponent's tag and rank only showed up once the game had *finished*, which made them useless during game 1. The app now reads who you're playing the moment the match begins, so their info is on screen within a couple of seconds — on the Live Session tab and on your stream overlay.

Their tag and character are read straight out of the replay file, so those show up instantly and stay visible even if Slippi's servers are slow or unreachable; their rank and Rating follow a moment later once their profile loads.

### 🔧 Direct-connect games from before v1.8.12 are now picked up

v1.8.12 started reading direct-connect replays, but only ones played *after* you updated — every direct game already in your replay folder stayed invisible, because the app had previously marked those files as "already checked" back when it was discarding them.

This release re-checks them once, automatically, in the background the first time you launch. If you play a lot of direct connect, expect the Unranked & Direct Stats tab to fill in with a large chunk of history that was there all along (in testing, nearly 5,000 games).

### 🐛 Fixes

- The overlay's "Show on overlay" toggles did nothing while a test/simulated set was playing. All of them now apply immediately, during a simulation or a real set.
- An opponent at Grandmaster could show the wrong rank colour on the Live Session tab.
- The opponent's rank medal now appears on the Live Session tab instead of just the rank name, and their tag is shown alongside their connect code.

---

## What's New in v1.8.12

### 🎮 Direct-connect games now show up in Unranked & Direct Stats

Direct-connect replays (friendlies played over direct connect, not ranked or unranked queue) were being silently dropped when the app scanned your replay folder, so the "Unranked & Direct Stats" tab only ever showed unranked games despite its name. Direct games are now parsed and included — thanks to community contributor Bruno Albero for the fix.

---

## What's New in v1.8.11

### 📊 Grades now measured against a much deeper benchmark

We rebuilt the grading benchmark on a dramatically larger, higher-level pool of play — about **2.1 million stat samples**, most of them from Platinum-and-above ranked matches, roughly **5× the previous benchmark**. Your set grades are scored against how real players actually perform, so a bigger, more representative sample means fairer and more stable grades. Two things you'll notice:

- **Many more matchups graded against their own data.** The number of character matchups with a dedicated baseline nearly doubled (**283 → 569**), so more of the exact matchups you play are compared to that same matchup instead of falling back to a general "your character vs everyone" average.
- **Your existing grades will refresh.** Because the baselines changed, past grades recalculate to use the new ones. Most grades move only slightly — the biggest shifts are in defense and survival stats, since high-level ranked players tend to live a bit longer per stock, so some grades tighten up.

---

## What's New in v1.8.10

### 🧊 Ice Climbers grades finally count Nana

Set grades in Ice Climbers matchups were distorted because the grading engine only ever watched the lead climber (Popo) — every hit, every bit of damage, and every edgeguard on **Nana was invisible**. That made correct anti-Ice-Climbers play (splitting pressure between the two climbers) look inefficient, and let Ice Climbers players' own neutral look better than it really was. The grader now sees **both climbers**: hitting either one counts as an opening, damage dealt to Nana counts, and Nana getting edgeguarded — or your Nana failing to make it back — now registers. Whether you play Ice Climbers or fight them, your grade reflects what actually happened on screen.

### 📊 A fuller grading benchmark for every character

We rebuilt the entire grading benchmark and ingested a lot more of the dataset this time — about **222,000 games, up from ~192,000**. The previous build had been throttled and quietly dropped a chunk of replays across the cast, so every character now has more matchup data behind its grades and your scores compare against a broader, more representative sample. Your existing grades will refresh to use the new baselines.

---

## What's New in v1.8.9

### 🎯 Your grades compare you to the right matchup again

Set grades are scored against how players perform in **your exact matchup** — but a benchmark rebuild a while back accidentally left most of the cast without their own matchup data, so unless you (or your opponent) played Fox, Falco, or Marth, your grade quietly fell back to a generic "your character vs everyone" baseline. We re-ran the full benchmark across **all 25 characters**, so matchups like Sheik vs Pikachu or Peach vs Jigglypuff are graded against real same-matchup data again. Your existing grades will refresh to use the restored baselines.

### 💯 A flawless stat now scores a perfect 100

If you posted a perfect rate on a stat — say a 100% recovery set — the score used to cap at 95, which looked off sitting next to a bar that fills all the way to 100. A flawless performance now scores a true **100**.

### 🎚️ Hide the post-set result and rating change separately (Premium)

The Live Stats overlay's "Show on overlay" controls gained two switches: the **Set Result** line (SET WON/LOST · score · vs opponent) and the per-set **Rating change** can now each be hidden on their own. The rating change is no longer tied to your main Rating toggle.

### 🧹 Tidier stacked overlay layout (Premium)

In the stacked layout, the always-on info (tag, rank, Rating, Today's stats) now groups at the **top**, and the things that pop in and out — the opponent line and the post-set grade/result — sit **underneath**. The post-set rating change is also now labelled **"LAST SET:"** so it's clear it's about the set you just finished.

---

## What's New in v1.8.8

### 🥊 See who your opponent actually plays (Premium)

The overlay's opponent line now shows your opponent's **real mains as character icons**, pulled straight from their Slippi profile — their top characters this season, not just whoever they happened to pick in game 1. Previously, if they switched characters mid-set, the overlay kept showing their old one until the next game finished. Now it shows their actual go-to characters from the moment the set starts.

### 🎯 A clearer live scoreboard + Rating display (Premium)

A few overlay polish items so things read at a glance on stream:

- **Live "Set Count:"** — the current set score now has its own clear row during a set, instead of being tucked at the end of the opponent's stats.
- **Rating, untangled** — your current Rating now sits with your name and rank, while the **"Today's stats"** block shows your **session change**, and a set's result briefly shows its own **"THIS SET"** Rating change. No more guessing which number is which.
- **"Rating" everywhere** — matched the wording to slippi.gg (was "MMR").

### 🔄 No more refreshing your OBS overlay after an update (Premium)

After the app updates, the overlay used to keep showing the old version until you manually hit **Refresh** on the Browser Source in OBS. It now **updates itself automatically** when a new version ships — set it up once and forget about it.

### 🩹 Replays played while the app was closed now show up on launch

If you played some ranked sets **without the app open**, those games weren't getting picked up until you ran a manual scan. The app now **scans for new replays automatically when it opens**, so your latest sets are there waiting for you.

---

## What's New in v1.8.7

### 🎚️ Choose exactly what shows on your OBS overlay (Premium)

The Live Stats overlay used to be all-or-nothing — every piece showed whether you wanted it or not. Now each element has its own on/off switch in the overlay setup: **tag, rank medal, rank name, MMR, session MMR change, global placement, season W/L, today's W/L, the opponent line, and the post-set grade**. Hide what you don't want on stream and keep the rest. The live preview updates as you toggle, and both the side-by-side and stacked layouts tidy themselves up around whatever you've hidden.

### 🔎 Search your grades by opponent code

The Grading tab has a new **Opponent Code** search box alongside the existing grade / result / character filters. Type part of a connect code to pull up just your sets against that player, with autocomplete from codes you've already graded.

---

## What's New in v1.8.6

### 🩹 Scanning replays works again if your replay folder isn't in your user folder

If your Slippi replays live somewhere other than your user folder — on another drive, or at a drive root like `C:\Slippi Replays` — scanning broke in v1.8.4/v1.8.5 with a **"forbidden path"** error. That was an over-tight file-access limit from the security hardening. The app can once again read replays wherever you keep them.

### 🗂️ The app reopens on whatever tab you left off on

Switching to a tab is now remembered between launches. If you quit the app on **Live Session** (or any other tab), the next time you open it you'll land right back there instead of getting bounced back to Ranked Sessions.

### 🔒 A bit more anonymous usage data

To help prioritize what gets built next, the app now anonymously notes when you **scan replays**, **start a Live Session**, **earn a set grade**, or **turn on the OBS overlay** — alongside the open / version ping that already exists. No replay contents, connect codes, or personal info — just counts. Same anonymous install ID as before.

---

## What's New in v1.8.5

### 🩹 Overlay preview shows up again in the app (Premium)

The **Live preview** box in the OBS overlay setup went blank in v1.8.4 — it showed nothing even though the overlay still worked correctly in OBS itself. That was a side effect of last version's security hardening (the stricter app content policy blocked the preview from rendering). The in-app preview is back, so you can once again see exactly what's on your overlay — and use **Simulate set result** to test it — without leaving the app.

---

## What's New in v1.8.4

### 🔑 Stay premium without re-linking Discord every week (Premium)

Premium access is verified through your linked Discord, and that link used to quietly expire about once a week — which is why some of you have had to **re-link Discord to get premium back** every so often (it often seemed to happen right after an update). The app now **renews the link automatically in the background**, so this should stop happening.

> ⚠️ **One last re-link — heads up:** because the old link can't be renewed, **every premium user will need to re-link Discord *one more time*** the next time their current link expires. After that single re-link, it renews silently on its own and you shouldn't have to do it again. If you find yourself dropped from premium once after updating, just re-link in the **Live Session** tab — that's expected, and it's the last time.

### 🔒 Security hardening

Under-the-hood safety improvements as the app grows: a stricter content policy in the app window, tighter file-access limits, and a locked-down telemetry endpoint. No change to how you use the app — just a smaller attack surface.

---

## What's New in v1.8.3

### 🩹 The previous set's grade no longer lingers into your next set (Premium)

When a ranked set ends, the Live Stats Overlay holds the result and grade for a few minutes — but it now **clears the moment your next set starts**, instead of leaving the old grade up through your first game of the next set. The 3-minute hold still applies whenever you stop playing; a new set just takes priority.

## What's New in v1.8.2

### 🎭 Filter your stats by your own character

The **Matchup Stats**, **All-Time Stats**, and **Unranked & Direct Stats** tabs now have a **Filter by Your Character** selector at the top. Pick one of your characters and the *whole tab* — every chart, the opponent spotlight, and the history tables — narrows to just the sets you played as that character. Perfect for dual mains who want to read each character's matchups separately. (Only appears once you've played more than one character.)

### 👤 Scout your opponent on the overlay (Premium)

While a ranked set is live, the Live Stats Overlay now shows who you're up against **before the set is decided** — their **tag**, **rank** (with the rank medal and color), **MMR**, and **season W–L record** (wins in green, losses in red). When the set ends, it flows into the set grade as before.

### ✨ Cleaner set-grade moment (Premium)

The post-set overlay now places your **standout stat beside the grade letter** instead of beneath it (e.g. `Openings / Kill: S`), filling out the space for a tidier, more readable result card.

---

## What's New in v1.8.1

### 🩹 Overlay fixes & polish (Premium)

- Your **set grade now appears on the overlay the instant it shows in the app** — no more ~10-second lag after a set ends.
- The overlay's **session MMR change** now shows a clear **+ / −** sign, not just color.
- New: a **standout stat under the set grade** — your **best** stat on a win, your **weakest** on a loss (e.g. "Openings / Kill A"), right beneath the letter.

### 🏆 Quit-outs now count

If your **opponent quits mid-set**, the set now completes and earns a **grade** (and counts as your win), as long as at least one full game was actually played. Previously an early ragequit could leave the set ungraded.

### 📈 Smarter Lead Maintenance & Comeback grading

Both stats were rescored to reflect **where the game actually ended up**, not just the size of the swing:

- **Lead Maintenance** now rewards *staying ahead*. Giving back part of a lead but holding on no longer tanks your grade — only truly blowing a big lead (and falling behind) earns an F.
- **Comeback** now rewards *actually completing* the comeback — clawing back to even or retaking the lead scores well, while a partial climb that's still losing scores lower. Deeper comebacks score higher.
- Your existing grades will refresh automatically — look for the **"Regrade stale"** button in the Grading tab.

---

## What's New in v1.8.0

### 📊 Live Stats Overlay for OBS (Premium)

A new always-on overlay that puts your full ranked identity on stream — and the set-grade overlay is now **built right into it**, so it's one Browser Source instead of two.

Always on, it shows:

- Your **tag**, **rank medal**, **MMR** (with your live **session +/− change** right beside it), **global placement**, and **season W/L**.
- A **Today's stats** line — your session record and rating change at a glance.

And the moment a **ranked set** ends, the panel briefly fills in the action — your **opponent**, the **score**, and your **set grade** (the letter that used to be its own overlay) — then shows the **MMR change** as it lands, before settling back to your stats.

**Two layouts** to fit your scene — a wide **side-by-side** card or a compact **stacked** one — switchable in the app. There's a **live preview** of exactly what's on your overlay, plus a **Simulate set result** button so you can set everything up without playing a game.

Setup is the same quick, server-less approach (no server, no extra window):

- Turn on **Live Stats Overlay** in the **Live Session** tab.
- Copy the file path it shows you.
- In **OBS**, add a **Browser Source** → check **Local file** → choose `stats.html`. Size it to taste; the background is transparent.

> **Upgrading from v1.7.0?** This replaces the standalone Set Grade Overlay. If you added that as its own Browser Source, you can remove it — your grade now appears inside the Live Stats overlay.

---

## What's New in v1.7.0

### 📺 Stream Overlay for OBS (Premium)

Show your set grade live on stream. The moment you finish a ranked set, your overall letter grade — in its grade color — **spins onto your overlay**, holds for a few seconds, then spins back off. Perfect for reacting to a fresh **S** on camera.

Setup is quick and runs entirely on your machine (no server, no extra window):

- Turn on **Stream Overlay** in the **Live Session** tab.
- Copy the file path it shows you.
- In **OBS**, add a **Browser Source** → check **Local file** → choose `overlay.html`. Done.

It only fires on completed **ranked sets** (not single games or unranked), the background is transparent so it sits cleanly over your gameplay, and it shows nothing between sets to keep things uncluttered.

---

## What's New in v1.6.2

### 🔄 Comeback & Lead Maintenance, rebuilt (Premium)

Fixed a bug where these two grades could flatly contradict the number next to them — a set could show **0% comeback graded S**, or a 0% lead maintenance graded F. The old stats were a blunt yes/no ("were you ever behind, and did you win?") scored against a lopsided curve, which produced nonsense in close matchups.

They now measure the **degree** of the swing, from stock count alone:

- **Comeback** rewards how much of a stock deficit you clawed back within a game — coming back from two stocks down counts for more than one — and scales up when you actually win the game.
- **Lead Maintenance** is the mirror: how well you held a stock lead instead of handing it back, scaled up when you close out the win.

On top of that, winning a set the hard way now shows in your grade: **coming back to win after dropping game 1 earns a bonus, calmly closing out a lead earns a smaller one, and blowing a game-1 lead costs you.**

Your existing grades will show the **stale** marker — hit **Regrade** to refresh them with the new scoring.

---

## What's New in v1.6.1

### 🛡️ Edgeguard & Recovery now counted correctly (Premium)

Fixed a bug that **undercounted your edgeguards and recoveries**. The grader stopped tracking an offstage exchange after 3 seconds — so kills that took longer to finish (chasing someone out and closing it at 4–6 seconds) were silently dropped, and slow recoveries weren't credited. The window is now 8 seconds, which covers virtually every real offstage exchange, and the community baselines were rebuilt to match. Your **Edgeguard %** and **Recovery %** now reflect what actually happened in your games.

### 🎨 Refreshed grade colors (Premium)

The **S grade is now hot pink** with a soft glow, so it's easy to tell apart from the yellow C grade at a glance. A couple of the other grade colors were nudged for clearer contrast.

### ✨ Quality of life

- **Jump to your Slippi profile**: a new button under your rating in the sidebar opens your slippi.gg profile page in one click.
- **Tidier "How Grading Works" panel**: removed the display-only execution-stats section to keep the focus on the stats that are actually scored.

---

## What's New in v1.6.0

### 🚀 Guided setup for new users (new)

If you haven't scanned any replays yet, the app now greets you with a setup screen that walks you through getting started — entering your connect code, picking your replay folder, and running your first scan — alongside quick-look cards for the main features (Live Session, Set Grades, Matchup Stats, and All-Time Stats).

### 🎯 Set Grades: more accurate and more transparent (Premium)

- **New "How Grading Works" panel**: open it from the Grading tab to see exactly how grades are built — how percentile scoring works, the S–F thresholds, each category's weight, and a plain-English description of what every stat measures.
- **More accurate stats**: several of the underlying calculations were rebuilt to match Slippi's own reference numbers — including respawn defense, average stock duration, opening conversions, tech chase, and neutral wins. Grades are now compared against a freshly rebuilt and much larger benchmark dataset, so your letter grades are more trustworthy than before.

### Grading refinements

- **Retired the "Hit Advantage" stat**: it measured almost the same thing as Opening Conversion Rate, so it was redundant. Its weight has moved to Openings per Kill.
- **Comeback Rate fix**: games where you were never behind in stocks no longer count as a "perfect" comeback — they're now left out of the comeback score instead of inflating it.

---

## What's New in v1.5.2

### Improvements

- **Sort by sample size**: The Win % vs Opponent Character chart (on both Matchup Stats and Unranked & Direct Stats) now has two new sort options — **Most Played** and **Least Played** — so you can quickly see your highest-volume matchups at the top or surface your rarest ones at the bottom.

---

## What's New in v1.5.1

### Improvements

- **Unranked & Direct Stats — Export CSV**: The Opponent History table now has an Export CSV button, matching the same feature on the Matchup Stats tab.

---

## What's New in v1.5.0

### 🕹️ Unranked & Direct Stats tab (new, Premium)

A new tab at the end of the tab bar shows stats for your unranked and direct-mode games — the replays that were always being stored but never surfaced anywhere.

- **Summary**: total games played, win %, and W–L record
- **Win % vs Opponent Character**: bar chart with A-Z, Best, and Worst sorting, plus per-character filter chips to focus on specific matchups
- **Your Characters**: win rate breakdown for each character you played
- **Opponent Spotlight**: Most Played, Best Record, and Worst Record vs individual opponents
- **Stage Win %**: win rate by stage across all your unranked games
- **Opponent History**: full searchable table of every opponent you've played, sorted by games played

### Bug fixes

- **Stage name clipping in charts**: Long stage names like "Fountain of Dreams" were being cut off in horizontal bar charts. All charts now size their label area automatically.

---

## What's New in v1.4.13

### Bug fixes

- **Premium access restored**: A Discord API outage caused some premium members to be incorrectly shown as not having premium access. This release fixes it:
  - If your access was incorrectly removed, it will be restored automatically the next time you launch the app — no need to re-link your Discord.
  - Premium verification now goes through a more reliable backend path that isn't affected by the same Discord endpoint outages.
  - Future Discord API hiccups will no longer silently downgrade your premium status.
- **macOS auto-update fix**: Earlier macOS builds shipped without the bundle format the auto-updater expects, causing the "invalid gzip header" error when trying to install updates. macOS auto-updates now work normally.

Sorry for the disruption.

---

## What's New in v1.4.9

### macOS support

Slippi Ranked Stats is now available on macOS. Download the `.dmg` below — works on both Apple Silicon and Intel Macs. All features including live session tracking, grading, and auto-updates are fully supported.

---

## What's New in v1.4.8

### New feature (Premium)

- **Live Session grade reveal**: When a set ends during a live watcher session, the Live Session tab now shows an animated grade card with your letter grade and the opponent context (e.g. "vs KARD#577 · Win 2–0"). Tap the Grading tab for the full per-category breakdown.

### Bug fixes

- **Rating History — season reset delta**: The first set of a new season was showing a large incorrect negative delta (e.g. −1395) because the change was calculated against the previous season's final rating. The Change column now shows — for any set that crosses a season boundary.

---

## What's New in v1.4.7

### Bug fixes

- **Scan history preserved across updates**: A previous migration could wipe your scan cache when updating, forcing a full rescan of your entire replay folder. This no longer happens — scan history is carried forward through updates.
- **Multi-folder duplicate filename fix**: If two replay folders contained files with the same filename, one would be silently skipped during scanning. Files are now tracked by their full path, so replays in different folders are always treated as distinct.
- **Export CSV confirmation**: Clicking "Export CSV" now briefly shows a "✓ Saved to Downloads" confirmation so it's clear the file was downloaded.

---

## What's New in v1.4.6

### Multi-folder replay scanning + open replays in Explorer (contributed by @customjack)

- **Multiple replay folders**: the sidebar now lets you add more than one replay folder — useful if your replays are spread across drives or directories. All folders are scanned together as one unified set. Existing installs migrate automatically with no data loss.
- **Open game files from Grade History**: expand any graded set and click a **Game 1 / Game 2 / …** button to open that replay's location directly in Explorer (or Finder on Mac).

---

## What's New in v1.4.5

### Improvements

- **Feedback & bug reports**: A new section at the bottom of the sidebar lets you send suggestions or report bugs directly from the app. They go straight to the developer.
- **Update banner**: When a new version is available, the banner now shows a "What's new" toggle so you can see the release notes before installing.

---

## What's New in v1.4.4

### New feature (Premium)

- **Grading tab — By Matchup view**: A new "By Matchup" toggle in the Grading tab lets you see your average grade for every character matchup you've played. Each row shows your record, overall average grade, and average scores for Neutral, Punish, and Defense. Click any matchup to expand a full per-stat breakdown with average values and letter grades for all 15 scored stats.

---

## What's New in v1.4.3

### Bug fixes

- **Premium access for Ko-fi supporters**: Ko-fi supporters who connected their Discord weren't getting premium features unlocked, even though Discord correctly granted them the **Slippi Ranked Stats** role. The app's role check was only looking at the Patreon-specific tier roles, which Ko-fi supporters don't have. The check now recognizes the Slippi Ranked Stats role itself, so anyone the supporter bots have flagged as a supporter (Patreon or Ko-fi) gets premium access. Existing Patreon premium users are unaffected.

---

## What's New in v1.4.2

### Bug fixes

- **Scanner — linked codes now picked up on scan**: Previously, scanning a replay folder only ingested replays where your primary connect code was a participant. Replays played under a linked code were silently skipped and permanently marked as already-scanned, so they wouldn't appear even after adding the code. The scanner now processes all linked codes in a single pass and routes each replay to the correct code's database. If you had replays missing for a linked code, a **Force Rescan All** will pick them up.

---

## What's New in v1.4.1

### Bug fixes

- **Grading tab — set count corrected**: "X of Y sets graded" no longer reports an inflated count when you have linked codes. Previously, grades saved for sets from a linked code were counted in the numerator even after that code was removed. The count, grade distribution chart, and stale-grade detection now all scope correctly to your active code list.
- **Rating History — season-end marker**: The orange diamond marking the end of a past season now correctly appears on the chart. It was previously invisible because the marker's timestamp didn't align with any data point on the axis.
- **Rating History — multi-code note**: A note now appears when you have linked codes explaining that rating history tracks only the code at the top of your list.

---

## What's New in v1.4.0

### ⚡ Ranked Sessions tab (redesigned)
The old "Last Session" tab is now **Ranked Sessions** — a full session browser. All your sessions are listed on the left; click any one to see the complete breakdown on the right. The most recent session is selected by default.

Each session shows:
- Summary stats (duration, sets, games, set W/L, win %, game W/L, wins/hour)
- Sets played with opponent, score, characters, and stages
- Score distribution (2-0, 2-1, 1-2, 0-2), Game 1 win rate, deciding game win rate
- Stage win % chart and momentum chart

### 📝 Grading tab (new)
Every completed ranked set now gets a letter grade — **S through F** — based on how your stats compare to community baselines built from 177,000+ Slippi replays (345,000 samples across 26 characters, 183 matchup entries).

- **Three scored categories**: Neutral (40%), Punish (40%), Defense (20%)
- **18 individual stats** — 15 scored, 3 execution stats shown as info-only (L-cancel, IPM, wavedash miss rate)
- **Matchup-specific baselines** when enough data exists, falling back to character-wide or overall baselines
- **Win bonus**: +5 to your overall score for winning the set
- Grade history persists across sessions; stale grades are flagged with a one-click regrade button
- Filter by grade letter, W/L result, character matchup; sort by date or score
- **Grade distribution bar chart**: the summary card now shows a proportional bar chart for each letter grade
- After a set completes in a live watcher session, the grade appears inline in the Live Session tab

### 🔗 Multi-code support
Link multiple connect codes together in the sidebar — stats, sessions, matchups, and grade history all merge across every linked code. Useful if you have an alt, an old code, or changed codes mid-season. Add or remove codes at any time.

- All codes in the list are equal — no "primary" designation needed
- Grading works correctly for sets from any linked code
- Grades are kept in sync across all linked code databases, so adding or removing a code doesn't require regrading

### 🔓 Ko-fi support
Unlock premium access through Ko-fi in addition to Patreon. Discord role verification works for both.

### Other improvements
- **Sidebar toggle**: replaced with a clean hamburger button consistent in both expanded and collapsed states
- **Tab renamed and reordered**: Ranked Sessions at position 1, Grading at position 5, Live Session at the end
- **Connect code switching**: switching codes correctly reloads all data for the new code
- **Grading tab load fix**: no more blank flash when switching back to the Grading tab

---

Download the installer below. Once installed, future updates are delivered automatically through the app.
