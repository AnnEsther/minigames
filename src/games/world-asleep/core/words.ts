export type Place = 'village' | 'museum' | 'lake';
/** What the lake quietly offers besides itself. */
export type Company = 'none' | 'breath' | 'body';

export const ANSWERS: { text: string; place: Place; company: Company }[] = [
  { text: 'My mind won’t stop thinking', place: 'museum', company: 'none' },
  { text: 'My body feels restless', place: 'village', company: 'body' },
  { text: 'I feel anxious', place: 'lake', company: 'breath' },
  { text: 'I’m tired but not sleepy', place: 'village', company: 'none' },
  { text: 'I just want something peaceful', place: 'lake', company: 'none' },
  { text: 'I don’t know', place: 'village', company: 'none' },
];

const GENTLE = [
  'Nothing here needs finishing.',
  'You may close your eyes whenever you like.',
  'There is nowhere else you need to be.',
  'You don’t have to fall asleep. You can simply rest.',
  'It will all still be here tomorrow.',
];

export const WORDS: Record<Place, readonly string[]> = {
  village: ['The village is getting ready for the night. Touch a light, and it will rest.', 'Drag to wander, if you like.', 'What you leave will settle by itself.', ...GENTLE],
  museum: ['Things that were forgotten rest here. Picture each one for a moment, then let it go.', ...GENTLE],
  lake: ['There is nothing to do here.', 'The boat knows how to float.', ...GENTLE],
};

export const COMPANY: Record<Company, readonly string[]> = {
  none: [],
  breath: [
    'The moonlight swells and fades. Breathe along with it, or don’t.', 'Any breath that feels easy is the right one.',
    'Notice where the bed is holding you.', 'Let each breath out be a little slower, if that is comfortable.', 'There is nothing to hold.',
  ],
  // A passive scan: noticing only, so that nothing has to be tensed by someone in pain.
  body: [
    'Let your feet be heavy, if they like.', 'Your legs have nowhere to go.', 'Your hands can lie open.', 'Let the bed carry your arms.',
    'Your shoulders may come down a little.', 'Let your jaw be loose.', 'Let your face go quiet.',
  ],
};

export const TO_THE_LAKE = 'The boat is ready, whenever you like.';

/** Offered only to someone who has been here a long time and is still awake. */
export const STILL_AWAKE = 'If resting feels hard tonight, that happens. It can help to get up for a while and do something quiet in dim light, away from bed, until you feel sleepy.';
