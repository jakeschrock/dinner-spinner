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
