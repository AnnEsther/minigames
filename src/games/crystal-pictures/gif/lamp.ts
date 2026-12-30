const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/**
 * Where the lamp is after `share` of its round (0 to 1): from the top left corner clockwise to each other corner and back,
 * from -1 to 1 across and down. It slows a little at the corners.
 */
export function lampAt(share: number): { x: number; y: number } {
  const way = (((share % 1) + 1) % 1) * 4;
  const from = CORNERS[Math.floor(way)]!, to = CORNERS[(Math.floor(way) + 1) % 4]!;
  const t = way % 1;
  const eased = (t + t * t * (3 - 2 * t)) / 2;
  return { x: from[0] + (to[0] - from[0]) * eased, y: from[1] + (to[1] - from[1]) * eased };
}
