export {
  initializeBoard,
  updateEcosystem,
  archivePackGroup,
  computeDinoOntogeneticSize,
  ensureDistinctGroupPackHues,
} from './lib/ecosystem';
export type { GameState } from './lib/ecosystem';

export { applyActionToSimulation } from './lib/viewerSync';

export {
  executeIntervention,
  dispatchSurvivalCharacterAction,
} from './lib/liveEventProcessor';
export type { InterventionType } from './lib/liveEventProcessor';

export {
  INITIAL_TIKTOK_BROADCAST_STATE,
  processIncomingTikTokEvent,
} from './lib/tiktokLiveClient';
export type { TikTokBroadcastState } from './lib/tiktokLiveClient';

export { createPaleoDataObject, findPaleoEntry } from './lib/paleoData';
export { MutationSystem } from './lib/mutationSystem';
export { CombatEngine } from './lib/combat';
export {
  SkeletalLagHistoryBuffer,
  evaluateSweptBoneCombatHit,
  getSpeciesAttackFrameProfile,
} from './lib/skeletalRig';
export { getMaxAllowedTileSpeed, clampDinoToMaxSpeed } from './lib/physics';
export { GRID_SIZE } from './constants';


