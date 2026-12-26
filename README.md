<img src="assets/icon.svg" width="64" height="64" alt="">

# City Trafix

**English** · [Deutsch](README.de.md)

A traffic game for your browser. The city grows by itself, you control the traffic. Keep it moving for eight weeks and earn up to three stars. The game ends early when too many trips wait too long at one destination.

**[Play now](https://sebasjps.github.io/city-trafix/en/)**

[![A city at rush hour with traffic lights, main roads and an accident](site/en/city.png)](https://sebasjps.github.io/city-trafix/en/)

## Controls

| Action | Effect |
|---|---|
| Tap a junction | Choose yield to the right, stop sign, priority road, traffic light or roundabout |
| Tap a junction, then “Send patrol” | The police wave the longest queue through for 30 seconds, then take a break |
| Tap a street | Make it one-way, tap again to reverse it, a third time to remove the rule |
| Road mode, then drag | Build your own road pieces, tap one to remove it |
| Widen a road, then tap | Turns a section into a main road with two lanes in each direction, tap again to undo |
| Trophy at the top right | Leaderboards for both levels |
| Space, `1`, `2` | Pause, normal speed, fast |
| Mouse wheel or two fingers, `+`, `-` | Zoom, then drag to move the map |
| `0` or “Whole city” | Zoom all the way out |
| `Esc` | Close the panel or leave road mode |

The game is available in English and German, you can switch on the start screen.

You choose the level at the start:

- **Normal**: you control the growing traffic.
- **Rush hour**: when many cars meet at a junction without a clear rule, the risk of an accident rises. First a warning sign appears, then cars crash and the junction is blocked for 20 seconds, on main roads only partly. Traffic lights, priority roads, stop signs and roundabouts lower the risk a lot, and a patrol clears an accident three times as fast.

A road turns orange and then red where cars have been standing for a while.

You can also rebuild while the game is paused. After each week you choose one of two rewards.

## Goal

After eight weeks the city is complete. There is one star for each of these:

- lasting eight weeks
- never having an overfull waiting bar
- completing six weekly tasks

From week 2 on there is a task every week, for example “never more than 4 waiting at the pool” or “send no patrol”. Tasks are optional: missing one costs nothing, completing one earns extra supplies. After the eight weeks you can keep playing without an end, and your trips count for the leaderboard. Stars and your best score stay in your browser.

## Development

```bash
npm install
npm run dev      # development server
npm test         # all tests, about 2 minutes (many simulated games)
npm run build    # static website in dist/
npm run preview  # look at dist/ locally
npm run build:pages  # start page and game for GitHub Pages in dist-pages/
```

- `src/sim`: game logic without browser access. All balance values are in `src/sim/config.ts`.
- `src/render`: drawing on the canvas.
- `src/ui`: controls. All texts in both languages are in `src/ui/i18n.ts`.
- `site`: start page in both languages on GitHub Pages. A push to `main` tests and publishes it together with the game.
- With `?stress=200` the development server fast-forwards until 200 cars are driving.

Code comments and design documents (`docs/superpowers`) are in German.

## Online leaderboard

The game is a static website, only the shared leaderboard needs PHP (7.4 or later) and MySQL or MariaDB. Without a server the game shows the leaderboard of this device.

1. Run `npm run build` and upload the contents of `dist/` to your web space.
2. There, in the folder `api`, copy `config.example.php` to `config.php` and enter your database credentials. This file belongs on the server only, not in the repository.
3. The tables `trafix_scores` and `trafix_names` are created with the first entry. You can delete unwanted entries there with phpMyAdmin.

**Game on GitHub Pages, leaderboard elsewhere:** upload only the folder `dist/api/` to a web space with `https` and set it up as in steps 2 and 3. Then tell GitHub the address and publish again:

```bash
gh variable set LEADERBOARD_URL --body "https://your-domain/api/leaderboard.php"
gh workflow run pages.yml
```

The start page then also shows the matching privacy note. To switch the shared leaderboard off, run `gh variable delete LEADERBOARD_URL` and publish again. If your game runs on another domain, enter it in `ORIGINS` in `public/api/leaderboard.php`.

Stored are the name, trips, week, level, time and a hash of the random device ID. A name belongs to the device that enters it first.

To test the script against a running server with an empty database:

```bash
TRAFIX_API=http://127.0.0.1:8080/api/leaderboard.php npx vitest run tests/server.test.ts
```

## Support

City Trafix is a hobby project. If you enjoy it, [buy me a coffee](https://buymeacoffee.com/sebasbe).

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): you may use, build on and share the game, but not sell it or use it commercially in any other way.
