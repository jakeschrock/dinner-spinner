# Dinner Spinner

An iPhone-friendly PWA: tap the knob to pick where to eat, and plan meals to cook at home.
Plain HTML/CSS/JS with no build step and no accounts. Data is saved on the phone (localStorage), and can be shared with a household (below).

## Features
- **Look**: a vintage rack-unit style: flat blue panel, white lettering, ruled boxes, red LEDs for what's active, a black knob in a ring of red lights. One theme (no light/dark switch). The app name uses Ciudad Nueva CAPS (bundled in `fonts/`); everything else is Andale Mono on a Mac and the phone's own monospace font on iPhone. Nothing loads from the internet.
- **Spin tab**: tap the knob to spin. Every choice has the same chance. Up to 12 choices get their own named light; with more, each spin shuffles them all and the lights aren't tied to any choice. The Result box under it shows the last result; tap it to see the choices again. The result stays until you switch modes or delete that choice.
  One soft chime note repeats while the knob turns and rings once more when it stops (the speaker button mutes it).
  The other sounds we tried are in `tools/sound-picker/`.
  The sliders button at the top opens **Customize wheel**: your cuisines (switch one off to skip it) and My places for Go out, and the protein/cuisine filters for Cook. "Go out" spins cuisines (Pizza, Tacos, …);
  uncheck one to skip it for now. Under Customize wheel → My places, save your own places and tag each with one or more
  cuisines; when the wheel lands, the popup lists your places for that cuisine (tap one to open it in Maps). "Cook" spins your saved meals and can plan the winner for tonight.
  Filter chips in Customize wheel narrow it to one protein (Beef, Chicken, Pork, Turkey, Lamb, Seafood, Vegetarian)
  and/or one cuisine. The protein is guessed from the meal's name, then its ingredients (broth and stock don't count),
  or set in Edit → Main protein. Filters reset each time the app opens.
- **Tabs**: Spin, Week, Meals, Sides. In Meals and Sides, one search box filters your list; type something and tap Find online to search the recipe sites. Each meal shows its protein, time and the day it's planned.
- **Meals tab** (details):
  - *This Week*: tap a day to pick a meal, roll a random one, or mark "Eating out".
  - *Sides*: after you pick a main, the app suggests sides that go with it (`sides.js`, plain rules, no AI).
    Sides you've paired with that main before come first (⭐) and the favorite is added automatically next time.
    Then sides from the same cuisine (guessed from the meal's name and ingredients, or set in Edit → Cuisine),
    and it balances the plate: a veggie or salad when the main already has rice/pasta/potatoes, a starch when it doesn't.
    Mixed-cuisine picks go under "Other sides". About 35 starter sides are built in; tap 📖 on one to save it to your sides.
  - *My Meals*: your main-course library with ingredients (one per line) and notes.
  - *Shopping list*: combines the ingredients (mains and sides) for the next 7 days, with check-offs and a Share button.
    A check-off clears itself once no planned meal needs that item, so last week's ticks don't carry over.
    (In a household, only right after a sync, so a meal the other phone just planned can't lose its ticks.)
  - *Find a recipe*: searches (all, or one picked with the Site filter) Smitten Kitchen, RecipeTin Eats, Bon Appétit and King Arthur
    Baking inside the app. Filters (remembered between searches): Vegetarian / Vegan, Slow cooker /
    Instant Pot / Air fryer / Sheet pan / One pot / Grill, and ≤ 30 min / ≤ 1 hour. Filters are plain
    rules that read each recipe's ingredients, steps and tags (no AI). Tap a result to preview it, + to add it.
    Milk Street, NYT Cooking and Serious Eats can't be searched (see below), so the sheet links to their own search.
  - *Import from link*: paste a recipe link and the app pulls in the name, ingredients,
    steps, time, servings and photo. Tap any meal to open a cooking view; the screen stays on while it's open
    (needs iOS 18.4 or later in a Home Screen app).
- **Sides tab**: every side in one list: yours first, then the built-in starter sides. Add one with + New side,
  Import from link, or Find a side online (searches tagged side dishes). Swipe left to delete; deleting a starter side
  hides it, and a link at the bottom brings hidden ones back. Sides are left off the wheel and Surprise me.

## Backup (💾 link at the bottom of each tab)
**Save a backup** saves everything (meals, sides, restaurants, plan, settings) as a `.json` file: on iPhone through the
share sheet (choose Save to Files), elsewhere as a download. **Restore from a backup** replaces everything on the phone
(and in the household, if sharing is on) after a confirmation. The app also asks the browser to keep its data
permanently (`navigator.storage.persist()`).

## Household sharing (👪 button)
Tap 👪 → **Start sharing** to get a 12-character household code; on another phone tap 👪 → **Join household**
and enter it (that phone's data is replaced with the household's). Meals, sides, restaurants, the week's plan,
side pairings and shopping check-offs are shared; sound, sort order, wheel mode and filters stay per phone.
Each household is a Durable Object in the relay (`Household` in `relay/worker.js`, free plan). Phones send only
the items they changed since their last sync, so two people editing different things never lose each other's work;
if both edit the same meal at once, the later save wins. Phones sync after each change, when the app opens or
comes back to the front, and every 20 seconds while open. Anyone with the code can see and edit the household.

## Recipe relay (`relay/`)
Browsers won't let the app read other sites directly, so imports go through a tiny Cloudflare Worker
on the free plan: https://dinner-spinner-relay.dinnerspinner.workers.dev
It only returns a page's schema.org recipe data (the standard format recipe sites publish; no AI), and
only answers requests from the app's own address (`ALLOWED_ORIGINS` in `relay/worker.js`).

It also searches the favorite sites (`SITES` in `relay/worker.js`): WordPress blogs through their
built-in search feed, Bon Appétit through its search page, King Arthur through its sitemap.
Not searchable: Milk Street (results load by JavaScript, no sitemap), Serious Eats and NYT Cooking (both block
Cloudflare from reading recipes; NYT since December 2026, its `SITES` entry is unused by the app now). If a site redesigns and its results stop showing, its entry in `SITES` needs updating.

    cd relay && npm install     # first time only
    npx wrangler dev            # run locally on :8787 (the app uses it when opened on localhost)
    npx wrangler deploy         # publish changes

## Try it on your Mac
    python3 -m http.server 8931
Then open http://localhost:8931

## Put it on your iPhone
The app has to be served over HTTPS for offline mode. Any free static host works:
- **Netlify Drop**: go to app.netlify.com/drop and drag this folder in.
- **GitHub Pages**: push the folder to a repo, then Settings → Pages → deploy from the main branch.

On the iPhone, open the URL in **Safari**, tap **Share → Add to Home Screen**.

## Updating
After changing files, bump `CACHE` in `sw.js` and `APP_VERSION` in `app.js` together. The app always loads the latest files when online (the saved copy is only for offline) and reloads itself when an update arrives. The version number shows at the bottom of each tab.
Icons are generated by `python3 tools/make_icons.py` (needs Pillow).
