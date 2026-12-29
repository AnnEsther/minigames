/** Lowest accuracy, in percent, that earns its star. */
export const ACCURACY_GOAL = 95;
/** A steady pace: pour, pick up, aim and hold. */
const SECONDS_PER_GEM = 3;

export const timeGoal = (gems: number): number => gems * SECONDS_PER_GEM;

/** Share of placed gems that went onto a matching symbol, in whole percent. Only a flawless picture gets 100. */
export const accuracy = (gems: number, wrong: number): number => Math.floor((gems / (gems + wrong)) * 100);

export interface Result {
  seconds: number;
  accuracy: number;
  stars: number;
}

export function score(gems: number, wrong: number, seconds: number): Result {
  const percent = accuracy(gems, wrong);
  return { seconds, accuracy: percent, stars: 1 + Number(percent >= ACCURACY_GOAL) + Number(seconds <= timeGoal(gems)) };
}

/** The record for a picture: the best of each, not necessarily from one go. */
export const best = (a: Result | undefined, b: Result): Result =>
  a ? { seconds: Math.min(a.seconds, b.seconds), accuracy: Math.max(a.accuracy, b.accuracy), stars: Math.max(a.stars, b.stars) } : b;

export const starText = (stars: number): string => '★'.repeat(stars) + '☆'.repeat(3 - stars);
