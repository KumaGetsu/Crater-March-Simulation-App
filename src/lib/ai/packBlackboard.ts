import { Dino } from '../../types';

export enum MacroDirective {
  DEFENSIVE_FORMATION = 0,
  MIGRATE_WATER = 1,
  FORAGE_SCATTER = 2,
  AMBUSH_ENCIRCLE = 3
}

export class PackBlackboard {
  // Matriarch issues high-level macro-directives to subordinates
  static evaluateMatriarchDirective(matriarch: Dino, threatProximity: number, herdThirst: number, herdHunger: number): MacroDirective {
    // Basic decision tree for the Matriarch to set the pack directive
    if (threatProximity < 30) {
      if (matriarch.species === 'carnivore') {
        return MacroDirective.AMBUSH_ENCIRCLE; // Predators attack
      } else {
        return MacroDirective.DEFENSIVE_FORMATION; // Herbivores defend
      }
    }
    
    if (herdThirst < 40) {
      return MacroDirective.MIGRATE_WATER;
    }
    
    if (herdHunger < 60) {
      return MacroDirective.FORAGE_SCATTER;
    }
    
    // Default wandering/foraging
    return MacroDirective.FORAGE_SCATTER;
  }
}
