// Field journal: lessons the player can discover from their own outcomes. No streaks, no
// login rewards. These are notes about how the ecosystem works, unlocked by experiencing it.
export const JOURNAL = {
  overhunt: { title: 'Overhunting', text: 'Your hunters ate their prey to extinction, then starved. A predator is only as safe as its prey population. Satiated hunters ("full → rest") leave prey to breed.', hint: 'Let a hunter win too well.' },
  boombust: { title: 'Boom and bust', text: 'Your species bred faster than its food could regrow, then crashed. Breeding pays off when food is plentiful, and floods the sea when it is not.', hint: 'Breed explosively in a small world.' },
  predation: { title: 'The food chain', text: 'Something ate you. Check the briefing: every resident that can eat you shows in red. Armour above a hunter’s bite, or more speed than it has, takes you off the menu.', hint: 'Be eaten.' },
  ageing: { title: 'An ageing population', text: 'Your species died of old age because no young were born. Breeding needs spare energy and plentiful local food. A starving species stops breeding before it starts dying.', hint: 'Live long, breed never.' },
  stranded: { title: 'Stranded', text: 'The tide went out and left you on dry rock. Lungs, a "return to water" rule, or living deeper all prevent it.', hint: 'Ignore the tide.' },
  vents: { title: 'Boiled', text: 'The vents kill anything with less than 2 armour that strays too close. The richest food in the deep sits right next to them.', hint: 'Swim into a black smoker.' },
  keystone: { title: 'Keystone species', text: 'Two or more other species drew a real share of their food from you. Being eaten is not always losing: the food web scores you for it.', hint: 'Feed the ecosystem.' },
  dominant: { title: 'Dominance', text: 'You held more than 30% of all living biomass. That works when you have found an empty niche. Look at what you outcompeted.', hint: 'Fill an empty niche.' },
  fear: { title: 'The landscape of fear', text: 'Prey that flees from every predator never stops to eat. Check the order of your rules: "predator near → flee" above "hungry → feed" means fear always wins.', hint: 'Starve while running away.' },
};

export const JOURNAL_ORDER = ['predation', 'boombust', 'overhunt', 'ageing', 'fear', 'keystone', 'dominant', 'stranded', 'vents'];

// Built-in rival "ghost" species for ranked arenas, so every arena is a fixed, comparable world.
const R = (c, a) => ({ c, a });
export const GHOSTS = {
  'reef-clash': { name: 'Ghost · Reefwraith', hue: 300, diet: 'filter', depth: 'deep', mutation: 0, count: 17, traits: { size: 4, speed: 0, armour: 0, sense: 0, breed: 3, lifespan: 2, glow: 3, amphib: 2 }, rules: [R('alone', 'school')] },
  'blue-gauntlet': { name: 'Ghost · Silverbolt', hue: 210, diet: 'filter', depth: 'deep', mutation: 0, count: 24, traits: { size: 2, speed: 3, armour: 1, sense: 3, breed: 3, lifespan: 4, glow: 0, amphib: 0 }, rules: [] },
  'lantern-dark': { name: 'Ghost · Candlejaw', hue: 30, diet: 'grazer', depth: 'floor', mutation: 0, count: 21, traits: { size: 1, speed: 2, armour: 0, sense: 2, breed: 3, lifespan: 4, glow: 4, amphib: 0 }, rules: [R('low_light', 'migrate')] },
  'vent-wars': { name: 'Ghost · Kilnshell', hue: 0, diet: 'grazer', depth: 'floor', mutation: 0, count: 10, traits: { size: 2, speed: 1, armour: 3, sense: 3, breed: 3, lifespan: 2, glow: 0, amphib: 0 }, rules: [R('predator_near', 'hide')] },
  carrion: { name: 'Ghost · Marrowdrift', hue: 60, diet: 'filter', depth: 'deep', mutation: 0, count: 24, traits: { size: 2, speed: 1, armour: 2, sense: 0, breed: 5, lifespan: 1, glow: 1, amphib: 2 }, rules: [] },
  'tide-race': { name: 'Ghost · Tidewalker', hue: 120, diet: 'scavenger', depth: 'floor', mutation: 0, count: 8, traits: { size: 4, speed: 2, armour: 0, sense: 0, breed: 1, lifespan: 2, glow: 3, amphib: 2 }, rules: [R('food_near', 'breed'), R('full', 'feed'), R('low_light', 'school')] },
};
