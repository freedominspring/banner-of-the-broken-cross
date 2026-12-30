import metadata from '../package.json';

export const GAME_TITLE = 'Banner of the Broken Cross';
export const GAME_VERSION = metadata.version;
export const BUILD_ID = `barbelo-horde-${GAME_VERSION}`;

// Campaign includes three authored missions. The chapter map handles progression.
export const CAMPAIGN_AVAILABLE = true;
export const CAMPAIGN_LOCK_REASON = 'Play Missions 01–03 in order. Each completed mission unlocks the next. Missions 04–80 are in development.';
