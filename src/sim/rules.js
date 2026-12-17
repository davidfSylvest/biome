// Behaviour rule vocabulary ("gambits"). Order of these arrays is part of the share-code format: append only.
export const CONDITIONS = [
  'always', 'predator_near', 'prey_near', 'hungry', 'starving', 'full', 'safe', 'crowded',
  'alone', 'low_light', 'corpse_near', 'young', 'old', 'on_land', 'attacked', 'food_near',
];
export const ACTIONS = [
  'feed', 'flee', 'hunt', 'school', 'migrate', 'hide', 'breed', 'rest', 'wander', 'ascend', 'descend', 'go_land', 'go_water',
];

export const COND_INFO = {
  always: { label: 'Always', desc: 'Always true. Put it last as a fallback.' },
  predator_near: { label: 'Predator near', desc: 'A creature that could eat you has been detected.' },
  prey_near: { label: 'Prey near', desc: 'Hunters only: a creature you can eat has been detected.' },
  hungry: { label: 'Hungry', desc: 'Energy is below 40%.' },
  starving: { label: 'Starving', desc: 'Energy is below 20%.' },
  full: { label: 'Well fed', desc: 'Energy is above 75%.' },
  safe: { label: 'Safe', desc: 'No predator has been detected.' },
  crowded: { label: 'Crowded', desc: '6 or more creatures are within close range.' },
  alone: { label: 'Alone', desc: 'None of your kind is within 120 units.' },
  low_light: { label: 'Low light', desc: 'The light here is below 45%.' },
  corpse_near: { label: 'Corpse near', desc: 'A carcass has been detected.' },
  young: { label: 'Young', desc: 'Not yet mature.' },
  old: { label: 'Old', desc: 'Past 75% of lifespan.' },
  on_land: { label: 'Out of water', desc: 'Currently out of the water.' },
  attacked: { label: 'Attacked', desc: 'Survived an attack within the last few seconds.' },
  food_near: { label: 'Food near', desc: 'Food for your diet is in range.' },
};

export const ACT_INFO = {
  feed: { label: 'Feed', desc: 'Eat according to your diet. This is also the default when no rule fires.' },
  flee: { label: 'Flee', desc: 'Swim away from the nearest threat at full speed.' },
  hunt: { label: 'Hunt', desc: 'Chase and attack the nearest prey at full speed.' },
  school: { label: 'School', desc: 'Swim with your kin. Confuses hunters, but food is shared.' },
  migrate: { label: 'Migrate', desc: 'Travel to your preferred depth.' },
  hide: { label: 'Hide', desc: 'Shelter against rock or seabed. Nearly invisible, but you do not eat.' },
  breed: { label: 'Breed early', desc: 'Breed at 55% energy instead of 80%. More, weaker generations.' },
  rest: { label: 'Rest', desc: 'Stay still to cut upkeep by 30%.' },
  wander: { label: 'Wander', desc: 'Roam at an easy pace.' },
  ascend: { label: 'Ascend', desc: 'Swim upward.' },
  descend: { label: 'Descend', desc: 'Swim downward.' },
  go_land: { label: 'Go ashore', desc: 'Needs lungs: crawl onto dry ground.' },
  go_water: { label: 'Return to water', desc: 'Head for the nearest water.' },
};
