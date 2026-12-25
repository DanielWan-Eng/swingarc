import { CLUBS, type Club } from './clubs';
/** Highest believable smash reading for a club, widened by measurement error (spec stage 9). */
export const smashLimit = (club: Club, smashErrorFrac: number) => Math.min(1.5, CLUBS[club].smash + 0.04) * (1 + 2 * smashErrorFrac);
