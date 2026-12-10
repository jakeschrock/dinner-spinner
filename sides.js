'use strict';
/* Side dishes: a starter list, and plain rules (no AI) that suggest sides for a main.
   Loaded before app.js. Everything here is pure: it reads the meals it's given. */

const CUISINES = {
  asian: 'Asian',
  mexican: 'Mexican',
  italian: 'Italian',
  indian: 'Indian',
  mediterranean: 'Mediterranean',
  american: 'American',
  seafood: 'Seafood',
  general: 'General',
};

// How well two different cuisines go together (same cuisine is always best).
const CUISINE_FRIENDS = {
  italian: { mediterranean: 2, american: 1, seafood: 1 },
  mediterranean: { italian: 2, indian: 1, seafood: 1 },
  indian: { mediterranean: 1 },
  american: { italian: 1, mexican: 1, seafood: 1 },
  mexican: { american: 1 },
  asian: {},
  // Fish and shellfish go well with lemony, herby and fresh sides from several cuisines.
  seafood: { mediterranean: 2, american: 2, italian: 1, asian: 1, mexican: 1 },
};

// Words that point to a cuisine. "strong" words count double.
const CUISINE_WORDS = {
  asian: {
    strong: 'soy sauce|tamari|fish sauce|oyster sauce|hoisin|miso|gochujang|sriracha|mirin|sake|rice vinegar|sesame oil|bok choy|lemongrass|teriyaki|stir[- ]?fry|fried rice|ramen|udon|soba|pad thai|lo mein|chow mein|curry paste|thai|korean|japanese|chinese|vietnamese|kimchi|wontons?|dumplings?|potstickers?|bulgogi|katsu|sushi|pho|banh mi|five[- ]spice|star anise|rice noodles?|kung pao|general tso|orange chicken|sweet and sour|edamame|nori|wasabi|galangal|kaffir|bibimbap',
    weak: 'ginger|sesame|scallions?|green onions?|coconut milk|curry|noodles|shiitake|cilantro|lime',
  },
  mexican: {
    strong: 'tortillas?|tacos?|burritos?|enchiladas?|quesadillas?|fajitas?|salsa|chipotle|jalape[nñ]os?|black beans|pinto beans|refried|queso|cotija|adobo|poblano|tomatillos?|mexican|tex[- ]mex|carnitas|al pastor|barbacoa|guacamole|nachos?|tostadas?|elote|chorizo|taco seasoning|pico de gallo|tamales?|mole|birria|chile verde',
    weak: 'cumin|chili powder|cilantro|lime|avocados?|corn|oregano|monterey jack|pepper jack',
  },
  italian: {
    strong: 'pasta|spaghetti|penne|rigatoni|fettuccine|linguine|lasagna|ravioli|tortellini|gnocchi|risotto|parmesan|parmigiano|pecorino|mozzarella|ricotta|marinara|pesto|meatballs?|prosciutto|pancetta|polenta|bolognese|alfredo|carbonara|pizza|piccata|marsala|cacciatore|italian|ziti|orecchiette|bucatini|cacio|calzone|focaccia|bruschetta|minestrone',
    weak: 'basil|oregano|balsamic|tomato sauce|crushed tomatoes|italian sausage|capers',
  },
  indian: {
    strong: 'garam masala|turmeric|tikka|masala|tandoori|dal|dahl|daal|paneer|naan|ghee|korma|vindaloo|biryani|chana|saag|palak|fenugreek|mustard seeds|curry leaves|butter chicken|indian|aloo|samosas?|chutney|raita|basmati',
    weak: 'curry|cardamom|coriander|cumin|lentils|chickpeas|yogurt|ginger|cilantro|coconut milk',
  },
  mediterranean: {
    strong: 'feta|tzatziki|hummus|tahini|pita|kalamata|za.?atar|sumac|harissa|shawarma|falafel|souvlaki|gyros?|greek|orzo|couscous|mediterranean|moroccan|kebabs?|kabobs?|halloumi|tabbouleh|baba ganoush|labneh|dukkah|lebanese|turkish|shakshuka|preserved lemon',
    weak: 'chickpeas|lamb|olives|lemon|oregano|cucumber|mint|dill|parsley|olive oil|eggplant',
  },
  american: {
    strong: 'bbq|barbecue|brisket|pulled pork|ribs|burgers?|hot dogs?|meatloaf|mac (and|&|n) cheese|ranch|buffalo|fried chicken|pot roast|sloppy joes?|cornbread|mashed potato(es)?|gravy|biscuits?|casserole|steaks?|pork chops?|wings|southern|cajun|creole|jambalaya|gumbo|grilled cheese|chicken tenders|chili con carne|beef chili|turkey chili|pot pie|ketchup|sandwich(es)?|cheeseburgers?|cheesesteak|shepherd.?s pie|chicken and dumplings',
    weak: 'cheddar|bacon|mustard|worcestershire|brown sugar|potatoes|corn|buttermilk|american cheese',
  },
  // Kept last: on a tie (e.g. "shrimp tacos", "salmon teriyaki") the other cuisine wins.
  seafood: {
    strong: 'seafood|fish(?! sauce)|salmon|tuna|cod|halibut|trout|tilapia|snapper|haddock|swordfish|mahi[- ]?mahi|sea bass|branzino|catfish|flounder|sole|shrimps?|prawns?|crabs?|crab ?cakes?|lobsters?|scallops?|clams?|mussels?|oysters?(?! sauce)|squid|calamari|octopus|scampi|chowder|cioppino|bouillabaisse|ceviche|poke|fish and chips|low ?country boil|shrimp boil|crawfish',
    weak: 'old bay|lemon|dill|capers|tartar sauce|cocktail sauce',
  },
};

const CUISINE_RES = Object.fromEntries(Object.entries(CUISINE_WORDS).map(([c, w]) => [c, {
  strong: new RegExp(`\\b(?:${w.strong})\\b`, 'gi'),
  weak: new RegExp(`\\b(?:${w.weak})\\b`, 'gi'),
}]));

const countMatches = (re, text) => (text.match(re) || []).length;

// Guess a cuisine from a meal's name (counts most) and ingredients.
// One generic word like "lemon" isn't enough; it stays "general".
function guessCuisine(meal) {
  const name = (meal.name || '').toLowerCase();
  const ing = (meal.ingredients || '').toLowerCase();
  let best = 'general';
  let bestScore = 0;
  for (const [c, re] of Object.entries(CUISINE_RES)) {
    const score = 6 * countMatches(re.strong, name) + 2 * countMatches(re.weak, name)
      + 2 * countMatches(re.strong, ing) + countMatches(re.weak, ing);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return bestScore >= 4 ? best : 'general';
}

const cuisineOf = (meal) => (meal.cuisine && CUISINES[meal.cuisine] ? meal.cuisine : guessCuisine(meal));

// The main starch in a dish, if it has one ("rice", "pasta", ...).
const STARCHES = [
  ['noodles', /\b(rice noodles?|noodles?|ramen|udon|soba|lo mein|chow mein)\b/i],
  ['pasta', /\b(spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|lasagna|pasta|orzo|gnocchi|ravioli|tortellini|ziti|bucatini|orecchiette)\b/i],
  ['rice', /\b(rice|risotto|biryani)\b(?! (vinegar|wine|paper|flour))/i],
  ['tortillas', /\b(tortillas?|taco shells?|tostadas?|tortilla chips)\b/i],
  ['potatoes', /\b(potato(es)?|fries|tater tots?|hash browns?)\b(?! starch)/i],
  ['bread', /\b(buns?|rolls|bread|baguette|naan|pitas?|sandwich(es)?|biscuits?|pizza|toast|ciabatta|sourdough|hoagie)\b(?! ?crumbs)/i],
  ['grains', /\b(couscous|quinoa|polenta|grits|farro|bulgur)\b/i],
];

function starchOf(meal) {
  const text = `${meal.name || ''}\n${meal.ingredients || ''}`;
  for (const [label, re] of STARCHES) if (re.test(text)) return label;
  return '';
}

const VEG_RE = /\b(broccoli|broccolini|carrots?|bell peppers?|red peppers?|green peppers?|spinach|kale|zucchini|lettuce|romaine|cabbage|green beans|snap peas|snow peas|peas|asparagus|cauliflower|mushrooms?|eggplant|bok choy|cucumbers?|corn|squash|brussels sprouts|arugula|chard|okra|celery|tomato(es)?|sweet potato(es)?|beets?|edamame|leeks?)\b/i;

// How many ingredient lines are vegetables (onions and garlic don't count).
const vegCount = (meal) => (meal.ingredients || '').split('\n').filter((l) => VEG_RE.test(l)).length;

const SIDE_TYPES = {
  starch: { icon: '🍚', label: 'Starch' },
  veg: { icon: '🥦', label: 'Veggie' },
  salad: { icon: '🥗', label: 'Salad' },
  bread: { icon: '🥖', label: 'Bread' },
};

function sideTypeOf(side) {
  if (side.sideType && SIDE_TYPES[side.sideType]) return side.sideType;
  const name = (side.name || '').toLowerCase();
  if (/salad|slaw|raita|caprese|tabbouleh|pico/.test(name)) return 'salad';
  if (/bread|rolls?\b|biscuits?|naan|pita|cornbread|toast|focaccia|garlic knots|muffins?|hush ?pupp/.test(name)) return 'bread';
  if (/rice|potato|fries|pasta|noodle|mac\b|macaroni|couscous|quinoa|polenta|beans|grits|stuffing|orzo|tots/.test(name)) return 'starch';
  if (VEG_RE.test(name)) return 'veg';
  return starchOf(side) ? 'starch' : 'veg';
}

/* --- Starter sides: ready to plan, no saving needed. Ids start with "s:". --- */
const STARTER_SIDES = [
  // Asian
  ['jasmine-rice', 'Steamed Jasmine Rice', 'asian', 'starch', '20 min', 'Jasmine rice, 1½ cups\nWater, 2¼ cups\nSalt', 'Rinse the rice until the water runs clear.\nBring rice, water and a pinch of salt to a boil.\nCover, turn to low and cook 15 minutes.\nRest 10 minutes off the heat, then fluff.'],
  ['garlic-bok-choy', 'Garlic Bok Choy', 'asian', 'veg', '10 min', 'Baby bok choy, 1 lb\nGarlic, 3 cloves\nSoy sauce, 1 tbsp\nSesame oil, 1 tsp\nNeutral oil, 1 tbsp', 'Halve the bok choy and mince the garlic.\nStir-fry the garlic in hot oil for 30 seconds.\nAdd bok choy and a splash of water; cook 3–4 minutes.\nToss with soy sauce and sesame oil.'],
  ['smashed-cucumber', 'Smashed Cucumber Salad', 'asian', 'salad', '10 min', 'Cucumbers, 2\nRice vinegar, 1 tbsp\nSoy sauce, 1 tbsp\nSesame oil, 1 tsp\nGarlic, 1 clove\nSugar, ½ tsp\nChili crisp (optional)', 'Smash the cucumbers with a knife and cut into chunks.\nSalt them and let drain 10 minutes.\nToss with the vinegar, soy sauce, sesame oil, garlic and sugar.\nTop with chili crisp if you like.'],
  ['sesame-green-beans', 'Sesame Green Beans', 'asian', 'veg', '15 min', 'Green beans, 1 lb\nSoy sauce, 1 tbsp\nSesame oil, 1 tsp\nGarlic, 2 cloves\nSesame seeds', 'Blister the green beans in a hot oiled skillet, 6–8 minutes.\nAdd garlic for the last minute.\nToss with soy sauce and sesame oil; sprinkle sesame seeds.'],
  ['egg-fried-rice', 'Egg Fried Rice', 'asian', 'starch', '15 min', 'Cooked rice (day-old), 3 cups\nEggs, 2\nFrozen peas and carrots, 1 cup\nGreen onions, 3\nSoy sauce, 2 tbsp\nNeutral oil, 2 tbsp', 'Scramble the eggs in a hot oiled pan; set aside.\nStir-fry the peas and carrots 2 minutes.\nAdd the rice and fry until hot and a little crisp.\nStir in soy sauce, eggs and green onions.'],
  ['asian-slaw', 'Sesame Ginger Slaw', 'asian', 'salad', '10 min', 'Coleslaw mix, 1 bag\nRice vinegar, 2 tbsp\nSoy sauce, 1 tbsp\nSesame oil, 1 tbsp\nHoney, 1 tsp\nFresh ginger, 1 tsp\nGreen onions, 2', 'Whisk the vinegar, soy sauce, sesame oil, honey and grated ginger.\nToss with the slaw mix and sliced green onions.'],
  // Mexican
  ['mexican-rice', 'Mexican Rice', 'mexican', 'starch', '30 min', 'Long-grain rice, 1 cup\nChicken broth, 2 cups\nTomato sauce, ½ cup\nOnion, ½\nGarlic, 2 cloves\nCumin, ½ tsp\nNeutral oil, 1 tbsp', 'Toast the rice in oil until golden.\nAdd onion and garlic for 1 minute.\nStir in broth, tomato sauce and cumin; bring to a boil.\nCover and simmer on low 18 minutes, then fluff.'],
  ['cilantro-lime-rice', 'Cilantro Lime Rice', 'mexican', 'starch', '20 min', 'Long-grain rice, 1½ cups\nWater, 2¼ cups\nLime, 1\nCilantro, ½ bunch\nSalt', 'Cook the rice with the water and a pinch of salt.\nFluff, then stir in lime juice, zest and chopped cilantro.'],
  ['black-beans', 'Seasoned Black Beans', 'mexican', 'starch', '10 min', 'Black beans, 2 cans\nGarlic, 2 cloves\nCumin, 1 tsp\nChili powder, ½ tsp\nLime, ½', 'Warm the garlic in a little oil.\nAdd the beans with some of their liquid, cumin and chili powder.\nSimmer 5 minutes, mash a few, and finish with lime.'],
  ['elote', 'Elote (Street Corn)', 'mexican', 'veg', '20 min', 'Corn on the cob, 4 ears\nMayonnaise, 3 tbsp\nCotija cheese, ½ cup\nChili powder\nLime, 1\nCilantro', 'Grill or broil the corn until charred in spots.\nBrush with mayo, roll in cotija.\nDust with chili powder; serve with lime and cilantro.'],
  ['guacamole', 'Guacamole & Chips', 'mexican', 'salad', '10 min', 'Avocados, 3\nLime, 1\nRed onion, ¼\nJalapeño, 1\nCilantro\nTortilla chips', 'Mash the avocados with lime juice and salt.\nStir in finely chopped onion, jalapeño and cilantro.\nServe with chips.'],
  // Italian
  ['garlic-bread', 'Garlic Bread', 'italian', 'bread', '15 min', 'Italian bread or baguette, 1 loaf\nButter, 4 tbsp\nGarlic, 3 cloves\nParsley\nParmesan (optional)', 'Mix soft butter with minced garlic and parsley.\nSplit the bread and spread it on.\nBake at 400°F for 10 minutes; broil 1 minute to crisp.'],
  ['caesar-salad', 'Caesar Salad', 'italian', 'salad', '10 min', 'Romaine, 2 heads\nCaesar dressing\nParmesan\nCroutons\nLemon, ½', 'Chop the romaine.\nToss with dressing and a squeeze of lemon.\nTop with shaved parmesan and croutons.'],
  ['caprese-salad', 'Caprese Salad', 'italian', 'salad', '10 min', 'Tomatoes, 3\nFresh mozzarella, 8 oz\nBasil\nOlive oil\nBalsamic glaze', 'Slice the tomatoes and mozzarella.\nLayer with basil leaves.\nDrizzle with olive oil and balsamic; season with salt and pepper.'],
  ['parmesan-zucchini', 'Parmesan Roasted Zucchini', 'italian', 'veg', '20 min', 'Zucchini, 3\nParmesan, ½ cup\nOlive oil, 2 tbsp\nGarlic powder\nItalian seasoning', 'Cut the zucchini into spears and toss with oil and seasonings.\nTop with parmesan.\nRoast at 425°F for 15 minutes until golden.'],
  // American
  ['mashed-potatoes', 'Mashed Potatoes', 'american', 'starch', '30 min', 'Yukon gold potatoes, 2 lb\nButter, 4 tbsp\nMilk, ½ cup\nSalt', 'Boil peeled, cut potatoes in salted water until tender, about 15 minutes.\nDrain and mash with butter and warm milk.\nSeason with salt and pepper.'],
  ['mac-and-cheese', 'Mac and Cheese', 'american', 'starch', '25 min', 'Elbow macaroni, 8 oz\nButter, 2 tbsp\nFlour, 2 tbsp\nMilk, 2 cups\nSharp cheddar, 2 cups', 'Cook the macaroni.\nMelt butter, whisk in flour, then slowly add milk; simmer until thick.\nStir in the cheddar until melted, then the pasta.'],
  ['coleslaw', 'Creamy Coleslaw', 'american', 'salad', '10 min', 'Coleslaw mix, 1 bag\nMayonnaise, ½ cup\nApple cider vinegar, 1 tbsp\nSugar, 1 tsp\nCelery seed (optional)', 'Whisk the mayo, vinegar, sugar and a pinch of salt.\nToss with the slaw mix and chill until dinner.'],
  ['cornbread', 'Cornbread', 'american', 'bread', '30 min', 'Cornmeal, 1 cup\nFlour, 1 cup\nSugar, ¼ cup\nBaking powder, 1 tbsp\nMilk, 1 cup\nEgg, 1\nButter, 4 tbsp', 'Mix the dry ingredients, then stir in milk, egg and melted butter.\nPour into a greased 8-inch pan.\nBake at 400°F for 20–25 minutes.'],
  ['oven-fries', 'Oven Fries', 'american', 'starch', '35 min', 'Russet potatoes, 3\nOlive oil, 2 tbsp\nSalt\nPaprika (optional)', 'Cut the potatoes into sticks and pat dry.\nToss with oil and salt.\nRoast at 450°F for 25–30 minutes, flipping once.'],
  ['baked-beans', 'Baked Beans', 'american', 'starch', '30 min', 'Navy or pork and beans, 2 cans\nBacon, 3 slices\nOnion, ½\nKetchup, ¼ cup\nBrown sugar, 2 tbsp\nMustard, 1 tbsp', 'Cook the bacon and onion until soft.\nStir in the beans, ketchup, brown sugar and mustard.\nSimmer 20 minutes until thick.'],
  ['corn-on-the-cob', 'Corn on the Cob', 'american', 'veg', '15 min', 'Corn on the cob, 4 ears\nButter\nSalt', 'Boil the corn for 5–7 minutes (or grill it).\nServe with butter and salt.'],
  // Mediterranean
  ['greek-salad', 'Greek Salad', 'mediterranean', 'salad', '10 min', 'Cucumber, 1\nTomatoes, 3\nRed onion, ½\nKalamata olives, ½ cup\nFeta, 4 oz\nOlive oil\nRed wine vinegar\nDried oregano', 'Chop the cucumber, tomatoes and onion.\nAdd olives and feta.\nDress with oil, vinegar, oregano, salt and pepper.'],
  ['lemon-couscous', 'Lemon Herb Couscous', 'mediterranean', 'starch', '10 min', 'Couscous, 1 cup\nBroth or water, 1¼ cups\nLemon, 1\nParsley\nOlive oil, 1 tbsp', 'Bring the broth to a boil; stir in couscous.\nCover off the heat for 5 minutes.\nFluff with lemon zest, juice, olive oil and parsley.'],
  ['hummus-pita', 'Hummus & Warm Pita', 'mediterranean', 'bread', '5 min', 'Hummus\nPita bread\nOlive oil\nPaprika', 'Warm the pita in the oven or a dry pan.\nTop the hummus with olive oil and paprika.'],
  ['lemon-potatoes', 'Greek Lemon Potatoes', 'mediterranean', 'starch', '45 min', 'Yukon gold potatoes, 2 lb\nLemon, 1\nOlive oil, ¼ cup\nGarlic, 3 cloves\nDried oregano\nBroth, ½ cup', 'Cut potatoes into wedges in a baking dish.\nToss with lemon juice, oil, garlic, oregano, salt and broth.\nRoast at 425°F for 40 minutes, turning once.'],
  // Indian
  ['basmati-rice', 'Basmati Rice', 'indian', 'starch', '20 min', 'Basmati rice, 1½ cups\nWater, 2¼ cups\nSalt\nCumin seeds (optional)', 'Rinse the rice.\nBoil with water, salt and cumin seeds.\nCover and cook on low 12 minutes; rest 5 and fluff.'],
  ['naan', 'Garlic Naan', 'indian', 'bread', '5 min', 'Naan, 4\nButter, 2 tbsp\nGarlic, 1 clove\nCilantro', 'Warm the naan in the oven or a skillet.\nBrush with garlic butter and sprinkle cilantro.'],
  ['raita', 'Cucumber Raita', 'indian', 'salad', '10 min', 'Plain yogurt, 1 cup\nCucumber, ½\nMint or cilantro\nCumin, ½ tsp', 'Grate the cucumber and squeeze out the water.\nStir into the yogurt with herbs, cumin and salt.'],
  ['spiced-cauliflower', 'Spiced Roasted Cauliflower', 'indian', 'veg', '30 min', 'Cauliflower, 1 head\nOlive oil, 2 tbsp\nCumin, 1 tsp\nTurmeric, ½ tsp\nGaram masala, ½ tsp', 'Cut cauliflower into florets.\nToss with oil, spices and salt.\nRoast at 425°F for 25 minutes.'],
  // Goes with most things
  ['green-salad', 'Simple Green Salad', 'general', 'salad', '5 min', 'Mixed greens, 1 bag\nCherry tomatoes\nCucumber\nVinaigrette', 'Toss the greens, tomatoes and sliced cucumber with vinaigrette.'],
  ['roasted-broccoli', 'Roasted Broccoli', 'general', 'veg', '20 min', 'Broccoli, 2 heads\nOlive oil, 2 tbsp\nGarlic, 2 cloves\nLemon, ½', 'Cut into florets and toss with oil, garlic and salt.\nRoast at 425°F for 15–18 minutes.\nFinish with a squeeze of lemon.'],
  ['roasted-potatoes', 'Roasted Baby Potatoes', 'general', 'starch', '35 min', 'Baby potatoes, 1½ lb\nOlive oil, 2 tbsp\nGarlic powder\nRosemary or thyme', 'Halve the potatoes and toss with oil, herbs and salt.\nRoast cut-side down at 425°F for 25–30 minutes.'],
  ['steamed-green-beans', 'Buttered Green Beans', 'general', 'veg', '10 min', 'Green beans, 1 lb\nButter, 1 tbsp\nLemon, ½', 'Steam or boil the green beans 4–5 minutes.\nToss with butter, salt and a little lemon.'],
  ['roasted-asparagus', 'Roasted Asparagus', 'general', 'veg', '15 min', 'Asparagus, 1 bunch\nOlive oil, 1 tbsp\nParmesan (optional)', 'Snap off the woody ends.\nToss with oil and salt.\nRoast at 425°F for 10–12 minutes.'],
].map(([slug, name, cuisine, sideType, time, ingredients, steps]) => ({
  id: `s:${slug}`, name, cuisine, sideType, time, ingredients, steps,
  kind: 'side', starter: true, notes: 'From the Dinner Spinner starter sides.',
}));

/* --- Ranking sides for a main --- */
function mainSummary(main) {
  const cuisine = cuisineOf(main);
  const starch = starchOf(main);
  return { cuisine, starch, vegHeavy: vegCount(main) >= 2 };
}

// pairCounts: { sideRef: timesPaired } for this main.
// Returns { info, suggested, other }; each item is { side, reason, score, paired }.
function rankSides(main, sides, pairCounts = {}) {
  const info = mainSummary(main);
  const items = sides.map((side) => {
    const sc = cuisineOf(side);
    const type = sideTypeOf(side);
    const reasons = [];
    let score = 0;

    const paired = pairCounts[side.id] || 0;
    if (paired) { score += 10 + paired; reasons.push('⭐ you’ve paired these'); }

    if (info.cuisine === 'general') { if (sc === 'general') { score += 3; reasons.push('goes with most things'); } }
    else if (sc === info.cuisine) { score += 5; reasons.push(CUISINES[sc]); }
    else if (sc === 'general') { score += 2; reasons.push('goes with most things'); }
    else if (CUISINE_FRIENDS[info.cuisine]?.[sc]) score += CUISINE_FRIENDS[info.cuisine][sc];
    else score -= 4; // different cuisines that don't go together

    // Tacos and sandwiches still go with rice, beans or fries; pasta doesn't need potatoes.
    const handheld = info.starch === 'tortillas' || info.starch === 'bread';
    if (info.starch) {
      if (type === 'starch') score -= handheld ? 0 : 2;
      else if (type === 'bread') score -= handheld ? 2 : 0;
      else { score += 1.5; reasons.push(`${type === 'salad' ? 'something fresh' : 'a veggie'} with the ${info.starch}`); }
    } else {
      if (type === 'starch') { score += 1.5; reasons.push('adds a starch'); }
      if (type === 'bread') score += 0.5;
    }
    if (!info.vegHeavy && (type === 'veg' || type === 'salad')) {
      score += 1;
      if (!info.starch) reasons.push('adds veggies');
    }
    return { side, type, score, paired, reason: reasons.slice(0, 2).join(' · ') };
  });

  items.sort((a, b) => b.score - a.score || a.side.name.localeCompare(b.side.name));
  const suggested = items.filter((x) => x.paired || x.score >= 2).slice(0, 6);
  const picked = new Set(suggested);
  const other = items.filter((x) => !picked.has(x))
    .sort((a, b) => a.side.name.localeCompare(b.side.name));
  return { info, suggested, other };
}

// A short description of a main for the side picker, e.g. "Asian · has rice".
function describeMain(info) {
  return [CUISINES[info.cuisine], info.starch && `has ${info.starch}`].filter(Boolean).join(' · ');
}

// What to type into the recipe search to find sides that go with a cuisine.
const SIDE_SEARCH = {
  asian: 'asian side dish', mexican: 'mexican side dish', italian: 'italian side dish',
  indian: 'indian side dish', mediterranean: 'mediterranean side dish', american: 'side dish',
  seafood: 'side dish for seafood', general: 'side dish',
};
