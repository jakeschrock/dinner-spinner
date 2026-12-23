# Dinner Spinner

iPhone PWA (plain HTML/CSS/JS, no build step) plus a Cloudflare Worker relay in `relay/`. See README.md.

## Set up on a new Mac

Only needed on a Mac where you'll run or deploy the relay. The app itself needs nothing installed.

| What | Which Mac | How to set it up | How to check it's there |
|---|---|---|---|
| Relay packages (`relay/node_modules`, includes Wrangler) | Whichever Mac works on the relay | `cd ~/Projects/"Dinner Spinner"/relay && npm install` (needs Node/npm) | `relay/node_modules/.bin/wrangler` exists |
| Wrangler sign-in to Cloudflare (for `npx wrangler deploy`) | Same | `npx wrangler login` from `relay/` (Jake approves in the browser) | `npx wrangler whoami` shows the account |
| Pillow (only for `tools/make_icons.py`) | Only if regenerating icons | `/usr/bin/python3 -m pip install --user Pillow` | `/usr/bin/python3 -c "import PIL"` works |

`node_modules` and `.wrangler` are excluded from Synology sync, so each Mac installs its own.

## Test copy with Jake's real meals

- Show changes at exactly `http://localhost:8931` (the `dinner-spinner` entry in `.claude/launch.json`). The browser keeps the test copy's data under that address, so don't change the port or clear its storage.
- Before showing Jake a change, check that the test copy has his meals, not the 3 samples (`state.meals.length`). If it doesn't, load the newest `private/dinner-spinner-backup-*.json` with the app's own Restore from a backup.
- It's a snapshot. When Jake sends a newer backup, put it in `private/` and restore it.
- `private/` is in `.gitignore` because the GitHub repo is public. Never commit it. It still syncs between the Macs through Synology Drive.
- Don't turn on household sharing in the test copy.

## Color page (for playing with colors)

- When Jake asks to play with the colors again, start the `dinner-spinner` test server if it isn't running and open `http://localhost:8931/tools/color-picker/` in the browser panel at iPhone size.
- It runs the real app with its colors swapped: panel, lines and text, lights. It never changes the app's own files, and it remembers his last mix in that browser.
- On 2026-12-23 he tried it and kept the original colors: panel `#1F4EB4`, lines and text `#FFFFFF`, lights `#FF5242`.
- It reads `styles.css` and swaps the whites and reds by matching their exact values, so check the page still works after changing colors there.
