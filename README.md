# Kabaddi Scorer

A raid-by-raid kabaddi scorer using PKL rules, built for tournaments. It runs in the browser, needs no internet once it's loaded, and saves everything on the device.

## Run it

Simplest: double-click `index.html`.

To use it on a phone or tablet on the same Wi-Fi, run this in this folder:

```bash
python3 -m http.server 8765
```

Then open `http://<this-computer's-IP>:8765` on the tablet. Once it's hosted online (for example on GitHub Pages), use **Add to Home Screen** and it opens like a normal app and works offline.

## How scoring works (for the operator)

Every raid is: tap a player, tap a player, press one button.

1. **Tap the raider** on the glowing mat.
2. **Tap the defender(s)** involved on the other mat. Tap a defender again to un-select them.
3. Press one of two big buttons:
   - **✅ … OUT**: the raider touched the selected defenders and got back. They go out, and the raiding team gets the points.
   - **🛑 Raider TACKLED by …**: the selected defender caught the raider. This only works with exactly **one** defender selected.
   - With nobody selected, the buttons become **Empty raid** and **Raider out**.

Optional extras: **BONUS** (when the bonus line is live), the **tried a tackle** chips (mark which touched defenders tried and failed to stop the raider), and **⋯ Other** (a defender or the raider stepped out of bounds).

The app handles the rest: revivals in the right order, all-outs (+2), super tackles (when 3 or fewer defenders are on the mat), do-or-die raids (after 2 empty raids), whether the bonus line is live (6 or more defenders), super raids, Super 10s and High 5s.

**Undo** reverses the last entry. To fix an older mistake, open **Log** and delete the wrong entry. Everything after it is recalculated.

## Punjab circle style

When you create a tournament, quick match or match, choose **Punjab circle style**. Each team has 8 players and up to 4 subs. One raider faces one stopper, nobody goes out, and every raid gives exactly 1 point to one team.

1. **Tap the raider.**
2. Optionally **tap the stopper** who went for him.
3. Press **✅ Raider POINT** (he touched and got back) or **🛑 STOPPED by …** (only one stopper can be selected). With no stopper tapped, the red button is **No touch / raider foul**.
4. **⚠️ Stopper foul** (two stoppers, or an illegal hold) gives the point to the raiding team.

The scorecard shows raid points, stops and the best stopper (jaafi).

## Features

- Tournaments: league, knockout, league + playoffs (top 2, top 4, PKL top 6, top 8), groups + knockout, optional 3rd-place match. You can add stages or single matches whenever you want.
- Knockout slots fill in automatically from standings and results. You can also pick the teams by hand.
- Standings use PKL points (5 for a win, 3 for a tie, 1 for losing by 7 or fewer, 0 otherwise). You can change them.
- Substitutions, green/yellow/red cards, time-outs, technical points, manual corrections.
- Match clock and 30-second raid timer with beeps. The screen stays awake during a match.
- Scorecard: points breakdown, top performers, score chart, full stats for each player, play-by-play. You can print it.
- Tournament leaderboards: total points, raiders, defenders, Super 10s, High 5s, super raids, super tackles, team stats.
- Backup and restore through a JSON file (on the Home screen).

## PKL Season 12 (2025) preset

**Load PKL Season 12 (2025)** (on Home, or in Settings) creates the real season: all 12 teams and squads, the actual 108-match league schedule, PKL 2025 rules (2 points for a win, every tie settled by a tie-breaker), and the new 8-team, 9-match playoffs (play-ins, eliminators, mini-qualifier, qualifiers, final). The source doesn't include jersey numbers, so players are numbered 1, 2, 3… in each team. To get to the playoffs quickly, use **Settings → Fill league matches with random results**. In any match's ⋯ menu, **Enter final score only** records a result without scoring it raid by raid.

## Development

There's no build step. It's plain HTML, CSS and JS.

- `js/engine.js`: match rules. Event-sourced, so the state is always recomputed from the list of events.
- `js/tournament.js`: fixtures, brackets, standings.
- `js/views-*.js`: the screens.
- Tests: `node tests/run.js`
