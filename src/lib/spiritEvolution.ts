import { Dino } from '../types';
import {
  ALL_ANCIENT_SKILLS_CATALOG,
  AncientEvolutionPathType,
  AncientSkillCategory,
  AncientSkillSpec,
  BaseSubspeciesKey,
  getSkillTreeForBaseSubspecies,
  lookupAncientSkillById,
  SPECIES_ANCIENT_SKILL_TREES,
} from './ancientSkillTrees';

export type {
  BaseSubspeciesKey,
  AncientSkillCategory,
  AncientEvolutionPathType,
  AncientSkillSpec,
};
export { SPECIES_ANCIENT_SKILL_TREES, getSkillTreeForBaseSubspecies };

export interface EvolvedSubspeciesSpec {
  id: string;
  baseSubspecies: BaseSubspeciesKey;
  pathSlot: 'path_a' | 'path_b';
  name: string;
  title: string;
  description: string;
  accentColor: string;
  glowColor: string;
  statModifiers: {
    maxHealthMult: number;
    maxStaminaMult: number;
    speedMult: number;
    biteForceMult: number;
    boneDensityMult: number;
    sizeBonus: number;
  };
}

export function normalizeBaseSubspecies(raw?: string | null): BaseSubspeciesKey {
  const s = (raw || '').toLowerCase();
  if (s.includes('tarbo')) return 'tarbosaurus';
  if (s.includes('acro')) return 'acrocanthosaurus';
  if (s.includes('cerato')) return 'ceratosaurus';
  if (s.includes('carno')) return 'carnotaurus';
  if (s.includes('ovi')) return 'oviraptor';
  if (s.includes('pachy')) return 'pachycephalosaurus';
  if (s.includes('para')) return 'parasaurolophus';
  if (s.includes('rex') || s.includes('tyranno')) return 'rex';
  if (s.includes('raptor') || s.includes('deino') || s.includes('utah') || s.includes('velo')) return 'raptor';
  if (s.includes('allo') || s.includes('saurophag')) return 'allo';
  if (s.includes('spino') || s.includes('bary')) return 'spino';
  if (s.includes('trike') || s.includes('tricera') || s.includes('toro')) return 'trike';
  if (s.includes('bronto') || s.includes('apato') || s.includes('brachio') || s.includes('diplo')) return 'bronto';
  if (s.includes('stego') || s.includes('kentro')) return 'stego';
  if (s.includes('anky') || s.includes('euoplo')) return 'anky';
  if (s.includes('ptero') || s.includes('pteran') || s.includes('quetz')) return 'ptero';
  if (s.includes('plesio') || s.includes('elasmo') || s.includes('liopleu')) return 'plesio';
  return 'rex';
}

export const EVOLVED_SUBSPECIES_CATALOG: Record<BaseSubspeciesKey, [EvolvedSubspeciesSpec, EvolvedSubspeciesSpec]> = {
  rex: [
    {
      id: 'rex_imperator',
      baseSubspecies: 'rex',
      pathSlot: 'path_a',
      name: 'Tyrannosaurus Imperator',
      title: 'Sovereign Osteophage (Path A)',
      description: 'Colossal fused-nasal ossification and 57,000 N bone-pulping jaw musculature forged by Ancient Spirit.',
      accentColor: '#ef4444',
      glowColor: '#f97316',
      statModifiers: { maxHealthMult: 1.28, maxStaminaMult: 1.12, speedMult: 1.04, biteForceMult: 1.32, boneDensityMult: 1.25, sizeBonus: 0.35 },
    },
    {
      id: 'rex_phantom',
      baseSubspecies: 'rex',
      pathSlot: 'path_b',
      name: 'Tyrannosaurus Noctis',
      title: 'Stereoscopic Stalker (Path B)',
      description: 'Streamlined nocturnal ambush tyrant with padded arctometatarsal stride and relentless pursuit.',
      accentColor: '#ec4899',
      glowColor: '#a855f7',
      statModifiers: { maxHealthMult: 1.14, maxStaminaMult: 1.30, speedMult: 1.18, biteForceMult: 1.20, boneDensityMult: 1.10, sizeBonus: 0.22 },
    },
  ],
  tarbosaurus: [
    {
      id: 'tarbo_imperium',
      baseSubspecies: 'tarbosaurus',
      pathSlot: 'path_a',
      name: 'Tarbosaurus Imperium',
      title: 'Nemegt Titan-Slayer (Path A)',
      description: 'Reinforced locking lower mandible and thickened maxillary struts engineered to fell giant sauropods.',
      accentColor: '#dc2626',
      glowColor: '#f97316',
      statModifiers: { maxHealthMult: 1.26, maxStaminaMult: 1.14, speedMult: 1.06, biteForceMult: 1.30, boneDensityMult: 1.24, sizeBonus: 0.32 },
    },
    {
      id: 'tarbo_cursor',
      baseSubspecies: 'tarbosaurus',
      pathSlot: 'path_b',
      name: 'Tarbosaurus Cursor',
      title: 'Gobi Floodplain Pursuer (Path B)',
      description: 'Narrower slicing skull and long cursorial legs built for blistering straight-line chases.',
      accentColor: '#f59e0b',
      glowColor: '#ef4444',
      statModifiers: { maxHealthMult: 1.14, maxStaminaMult: 1.32, speedMult: 1.20, biteForceMult: 1.18, boneDensityMult: 1.10, sizeBonus: 0.20 },
    },
  ],
  acrocanthosaurus: [
    {
      id: 'acro_colossus',
      baseSubspecies: 'acrocanthosaurus',
      pathSlot: 'path_a',
      name: 'Acrocanthosaurus Colossus',
      title: 'High-Spined Titan (Path A)',
      description: 'Towering 65cm dorsal neural-spine muscle ridge powering unstoppable torsional wrestling grapples.',
      accentColor: '#e11d48',
      glowColor: '#f97316',
      statModifiers: { maxHealthMult: 1.28, maxStaminaMult: 1.16, speedMult: 1.05, biteForceMult: 1.28, boneDensityMult: 1.24, sizeBonus: 0.34 },
    },
    {
      id: 'acro_sanguis',
      baseSubspecies: 'acrocanthosaurus',
      pathSlot: 'path_b',
      name: 'Acrocanthosaurus Sanguis',
      title: 'Crimson Flesh-Shearer (Path B)',
      description: 'Hyper-serrated shark-like dentition and agile forelimb hooks built for catastrophic hemorrhage.',
      accentColor: '#be123c',
      glowColor: '#fb7185',
      statModifiers: { maxHealthMult: 1.16, maxStaminaMult: 1.30, speedMult: 1.16, biteForceMult: 1.24, boneDensityMult: 1.12, sizeBonus: 0.24 },
    },
  ],
  ceratosaurus: [
    {
      id: 'cerato_nasicornis_rex',
      baseSubspecies: 'ceratosaurus',
      pathSlot: 'path_a',
      name: 'Ceratosaurus Nasicornis Rex',
      title: 'Blade-Fanged Sovereign (Path A)',
      description: 'Elongated 12cm maxillary blade fangs, tall nasal crest, and armored dorsal osteoderm scutes.',
      accentColor: '#ef4444',
      glowColor: '#fbbf24',
      statModifiers: { maxHealthMult: 1.24, maxStaminaMult: 1.18, speedMult: 1.10, biteForceMult: 1.28, boneDensityMult: 1.22, sizeBonus: 0.28 },
    },
    {
      id: 'cerato_fluviatilis',
      baseSubspecies: 'ceratosaurus',
      pathSlot: 'path_b',
      name: 'Ceratosaurus Fluviatilis',
      title: 'Crocodilian River Stalker (Path B)',
      description: 'Deep laterally compressed swimming tail and 65° whip-neck yaw dominating Morrison river corridors.',
      accentColor: '#0ea5e9',
      glowColor: '#14b8a6',
      statModifiers: { maxHealthMult: 1.14, maxStaminaMult: 1.34, speedMult: 1.22, biteForceMult: 1.18, boneDensityMult: 1.10, sizeBonus: 0.20 },
    },
  ],
  carnotaurus: [
    {
      id: 'carno_taurus',
      baseSubspecies: 'carnotaurus',
      pathSlot: 'path_a',
      name: 'Carnotaurus Taurus',
      title: 'Supraorbital Battering Bull (Path A)',
      description: 'Thickened bull-like brow horns and shock-absorbing skull dome engineered for high-speed frontal ramming.',
      accentColor: '#dc2626',
      glowColor: '#f59e0b',
      statModifiers: { maxHealthMult: 1.24, maxStaminaMult: 1.20, speedMult: 1.14, biteForceMult: 1.26, boneDensityMult: 1.24, sizeBonus: 0.26 },
    },
    {
      id: 'carno_velocis',
      baseSubspecies: 'carnotaurus',
      pathSlot: 'path_b',
      name: 'Carnotaurus Velocis',
      title: 'Patagonian Sprint Phantom (Path B)',
      description: 'Hyper-developed caudofemoralis sprint piston delivering unmatched burst velocity across open plains.',
      accentColor: '#f97316',
      glowColor: '#facc15',
      statModifiers: { maxHealthMult: 1.12, maxStaminaMult: 1.36, speedMult: 1.26, biteForceMult: 1.16, boneDensityMult: 1.08, sizeBonus: 0.18 },
    },
  ],
  oviraptor: [
    {
      id: 'ovi_custos',
      baseSubspecies: 'oviraptor',
      pathSlot: 'path_a',
      name: 'Oviraptor Custos',
      title: 'Grand Feathered Broodmother (Path A)',
      description: 'Expanded pennaceous brooding canopy, thick keratin crushing beak, and fearless nest-defense fury.',
      accentColor: '#f59e0b',
      glowColor: '#fb923c',
      statModifiers: { maxHealthMult: 1.24, maxStaminaMult: 1.22, speedMult: 1.14, biteForceMult: 1.26, boneDensityMult: 1.18, sizeBonus: 0.22 },
    },
    {
      id: 'ovi_velox',
      baseSubspecies: 'oviraptor',
      pathSlot: 'path_b',
      name: 'Oviraptor Velox',
      title: 'Gobi Dune Phantom (Path B)',
      description: 'Ultra-agile feathered runner mastering 42 km/h zig-zag evasion and lightning 85° neck-snap pecks.',
      accentColor: '#38bdf8',
      glowColor: '#a855f7',
      statModifiers: { maxHealthMult: 1.12, maxStaminaMult: 1.36, speedMult: 1.25, biteForceMult: 1.16, boneDensityMult: 1.08, sizeBonus: 0.14 },
    },
  ],
  spino: [
    {
      id: 'spino_leviathan',
      baseSubspecies: 'spino',
      pathSlot: 'path_a',
      name: 'Spinosaurus Leviathan',
      title: 'Emperor of the Nile Delta (Path A)',
      description: 'Towering 2m vascular sail, pachyostotic diving bones, and massive scythe foreclaws.',
      accentColor: '#06b6d4',
      glowColor: '#3b82f6',
      statModifiers: { maxHealthMult: 1.30, maxStaminaMult: 1.20, speedMult: 1.08, biteForceMult: 1.28, boneDensityMult: 1.22, sizeBonus: 0.36 },
    },
    {
      id: 'spino_abyssus',
      baseSubspecies: 'spino',
      pathSlot: 'path_b',
      name: 'Spinosaurus Abyssus',
      title: 'Hydro-Sensory River Ghost (Path B)',
      description: 'Hyper-sensitive rostral pressure pits and eel-like paddle tail dominating deep waterways.',
      accentColor: '#0ea5e9',
      glowColor: '#22d3ee',
      statModifiers: { maxHealthMult: 1.16, maxStaminaMult: 1.35, speedMult: 1.20, biteForceMult: 1.22, boneDensityMult: 1.12, sizeBonus: 0.24 },
    },
  ],
  plesio: [
    {
      id: 'plesio_abyssalis',
      baseSubspecies: 'plesio',
      pathSlot: 'path_a',
      name: 'Plesiosaurus Abyssalis',
      title: 'Pelagic Reef Leviathan (Path A)',
      description: 'Dense gastralia belly-plating, gastrolith ballast, and thunderous four-wing hydrofoil thrust.',
      accentColor: '#0284c7',
      glowColor: '#06b6d4',
      statModifiers: { maxHealthMult: 1.30, maxStaminaMult: 1.22, speedMult: 1.14, biteForceMult: 1.26, boneDensityMult: 1.22, sizeBonus: 0.34 },
    },
    {
      id: 'plesio_serpentis',
      baseSubspecies: 'plesio',
      pathSlot: 'path_b',
      name: 'Plesiosaurus Serpentis',
      title: '40-Vertebrae Reef Phantom (Path B)',
      description: 'Whip-fast serpentine neck-dart reach and interlocking needle teeth trapping fish and foes alike.',
      accentColor: '#14b8a6',
      glowColor: '#38bdf8',
      statModifiers: { maxHealthMult: 1.16, maxStaminaMult: 1.36, speedMult: 1.24, biteForceMult: 1.18, boneDensityMult: 1.10, sizeBonus: 0.22 },
    },
  ],
  ptero: [
    {
      id: 'ptero_sovereign',
      baseSubspecies: 'ptero',
      pathSlot: 'path_a',
      name: 'Pterodactylus Sovereign',
      title: 'Solnhofen Sky-King (Path A)',
      description: 'Expanded cranial crest, actinofibril-armored wings, and devastating stoop-dive beak power.',
      accentColor: '#818cf8',
      glowColor: '#c084fc',
      statModifiers: { maxHealthMult: 1.24, maxStaminaMult: 1.28, speedMult: 1.16, biteForceMult: 1.24, boneDensityMult: 1.16, sizeBonus: 0.28 },
    },
    {
      id: 'ptero_zephyrus',
      baseSubspecies: 'ptero',
      pathSlot: 'path_b',
      name: 'Pterodactylus Zephyrus',
      title: 'Thermal Soaring Phantom (Path B)',
      description: 'Hollow pneumatic air-sac skeleton built for endless thermal soaring and razor fish-skimming.',
      accentColor: '#38bdf8',
      glowColor: '#22d3ee',
      statModifiers: { maxHealthMult: 1.12, maxStaminaMult: 1.42, speedMult: 1.26, biteForceMult: 1.14, boneDensityMult: 1.06, sizeBonus: 0.16 },
    },
  ],
  trike: [
    {
      id: 'trike_titanus',
      baseSubspecies: 'trike',
      pathSlot: 'path_a',
      name: 'Triceratops Titanus',
      title: 'Hell Creek Bastion (Path A)',
      description: '3-meter solid parietosquamosal bone frill ringed with epoccipital spikes and immovable bulk.',
      accentColor: '#10b981',
      glowColor: '#34d399',
      statModifiers: { maxHealthMult: 1.34, maxStaminaMult: 1.14, speedMult: 1.03, biteForceMult: 1.24, boneDensityMult: 1.34, sizeBonus: 0.34 },
    },
    {
      id: 'trike_torvus',
      baseSubspecies: 'trike',
      pathSlot: 'path_b',
      name: 'Triceratops Torvus',
      title: 'Ballistic Gore Charger (Path B)',
      description: 'Lengthened curved brow horns and agile syncervical neck pivot built for rapid counter-charges.',
      accentColor: '#eab308',
      glowColor: '#f59e0b',
      statModifiers: { maxHealthMult: 1.20, maxStaminaMult: 1.28, speedMult: 1.16, biteForceMult: 1.32, boneDensityMult: 1.20, sizeBonus: 0.24 },
    },
  ],
  stego: [
    {
      id: 'stego_armatus',
      baseSubspecies: 'stego',
      pathSlot: 'path_a',
      name: 'Stegosaurus Armatus',
      title: 'Thagomizer Colossus (Path A)',
      description: '75cm keratin-sheathed tail spikes and reinforced dermal throat ossicles repelling apex carnivores.',
      accentColor: '#f59e0b',
      glowColor: '#ef4444',
      statModifiers: { maxHealthMult: 1.30, maxStaminaMult: 1.16, speedMult: 1.05, biteForceMult: 1.34, boneDensityMult: 1.30, sizeBonus: 0.32 },
    },
    {
      id: 'stego_solaris',
      baseSubspecies: 'stego',
      pathSlot: 'path_b',
      name: 'Stegosaurus Solaris',
      title: 'Vascular Plate Sovereign (Path B)',
      description: 'Giant blood-flushing solar plates fueling rapid rear-pivot agility and tireless endurance.',
      accentColor: '#fbbf24',
      glowColor: '#f97316',
      statModifiers: { maxHealthMult: 1.18, maxStaminaMult: 1.34, speedMult: 1.18, biteForceMult: 1.22, boneDensityMult: 1.18, sizeBonus: 0.22 },
    },
  ],
  anky: [
    {
      id: 'anky_bastion',
      baseSubspecies: 'anky',
      pathSlot: 'path_a',
      name: 'Ankylosaurus Bastion',
      title: 'Scollard Dreadnought (Path A)',
      description: 'Continuous fused osteoderm fortress with armored eyelids and immovable low-center-of-gravity poise.',
      accentColor: '#64748b',
      glowColor: '#94a3b8',
      statModifiers: { maxHealthMult: 1.38, maxStaminaMult: 1.16, speedMult: 1.04, biteForceMult: 1.26, boneDensityMult: 1.42, sizeBonus: 0.30 },
    },
    {
      id: 'anky_seismis',
      baseSubspecies: 'anky',
      pathSlot: 'path_b',
      name: 'Ankylosaurus Seismis',
      title: '100,000 N Femur-Breaker (Path B)',
      description: 'Hypertrophied ossified tail-handle tendons whipping a colossal bone club with shattering speed.',
      accentColor: '#d97706',
      glowColor: '#f59e0b',
      statModifiers: { maxHealthMult: 1.24, maxStaminaMult: 1.28, speedMult: 1.14, biteForceMult: 1.38, boneDensityMult: 1.28, sizeBonus: 0.24 },
    },
  ],
  pachycephalosaurus: [
    {
      id: 'pachy_goliath',
      baseSubspecies: 'pachycephalosaurus',
      pathSlot: 'path_a',
      name: 'Pachycephalosaurus Goliath',
      title: 'Iron-Dome Colossus (Path A)',
      description: '30cm solid fibrolamellar bone dome and shock-absorbing spine built to crack predator ribs.',
      accentColor: '#f97316',
      glowColor: '#ef4444',
      statModifiers: { maxHealthMult: 1.28, maxStaminaMult: 1.18, speedMult: 1.10, biteForceMult: 1.32, boneDensityMult: 1.34, sizeBonus: 0.26 },
    },
    {
      id: 'pachy_nimble',
      baseSubspecies: 'pachycephalosaurus',
      pathSlot: 'path_b',
      name: 'Pachycephalosaurus Nimble',
      title: 'Lance Ridge Skirmisher (Path B)',
      description: 'Ossified-tendon tail counterbalance powering rapid hit-and-run flank-butts and dodging.',
      accentColor: '#22c55e',
      glowColor: '#10b981',
      statModifiers: { maxHealthMult: 1.16, maxStaminaMult: 1.36, speedMult: 1.24, biteForceMult: 1.20, boneDensityMult: 1.16, sizeBonus: 0.18 },
    },
  ],
  parasaurolophus: [
    {
      id: 'para_resonans',
      baseSubspecies: 'parasaurolophus',
      pathSlot: 'path_a',
      name: 'Parasaurolophus Resonans',
      title: 'Cathedral-Crest Patriarch (Path A)',
      description: '2-meter looped hollow nasal trumpet projecting mile-wide infrasonic harmonics and herd dominance.',
      accentColor: '#10b981',
      glowColor: '#38bdf8',
      statModifiers: { maxHealthMult: 1.28, maxStaminaMult: 1.24, speedMult: 1.10, biteForceMult: 1.22, boneDensityMult: 1.22, sizeBonus: 0.30 },
    },
    {
      id: 'para_cursor',
      baseSubspecies: 'parasaurolophus',
      pathSlot: 'path_b',
      name: 'Parasaurolophus Cursor',
      title: 'Dinosaur Park Strider (Path B)',
      description: 'Tireless facultative-bipedal endurance runner outlasting apex pursuers across floodplains.',
      accentColor: '#14b8a6',
      glowColor: '#34d399',
      statModifiers: { maxHealthMult: 1.18, maxStaminaMult: 1.40, speedMult: 1.24, biteForceMult: 1.16, boneDensityMult: 1.12, sizeBonus: 0.20 },
    },
  ],
  raptor: [
    {
      id: 'raptor_strider',
      baseSubspecies: 'raptor',
      pathSlot: 'path_a',
      name: 'Utahraptor Vorax',
      title: 'Blood-Talon Packlord (Path A)',
      description: 'Enlarged sickle talons and heightened pack synchronicity fueled by Ancient Spirit Pressure.',
      accentColor: '#f97316',
      glowColor: '#ef4444',
      statModifiers: { maxHealthMult: 1.20, maxStaminaMult: 1.25, speedMult: 1.16, biteForceMult: 1.28, boneDensityMult: 1.15, sizeBonus: 0.25 },
    },
    {
      id: 'raptor_zephyr',
      baseSubspecies: 'raptor',
      pathSlot: 'path_b',
      name: 'Deinonychus Zephyrus',
      title: 'Gale-Feather Phantom (Path B)',
      description: 'Feather-crested cursorial specialist with unmatched dash velocity and vaulting agility.',
      accentColor: '#38bdf8',
      glowColor: '#818cf8',
      statModifiers: { maxHealthMult: 1.12, maxStaminaMult: 1.35, speedMult: 1.24, biteForceMult: 1.16, boneDensityMult: 1.08, sizeBonus: 0.18 },
    },
  ],
  allo: [
    {
      id: 'allo_saurophaganax',
      baseSubspecies: 'allo',
      pathSlot: 'path_a',
      name: 'Saurophaganax Maximus',
      title: 'Lord of Lizard-Eaters (Path A)',
      description: 'Massive Jurassic apex evolution with serrated hatchet-jaws and heavy vertebral armor.',
      accentColor: '#f43f5e',
      glowColor: '#fb923c',
      statModifiers: { maxHealthMult: 1.26, maxStaminaMult: 1.18, speedMult: 1.08, biteForceMult: 1.26, boneDensityMult: 1.22, sizeBonus: 0.32 },
    },
    {
      id: 'allo_crimson',
      baseSubspecies: 'allo',
      pathSlot: 'path_b',
      name: 'Allosaurus Cruentus',
      title: 'Flesh-Reaver (Path B)',
      description: 'Specialized for rapid tissue laceration, relentless stamina, and high-speed pack encirclement.',
      accentColor: '#dc2626',
      glowColor: '#f59e0b',
      statModifiers: { maxHealthMult: 1.15, maxStaminaMult: 1.32, speedMult: 1.20, biteForceMult: 1.20, boneDensityMult: 1.10, sizeBonus: 0.22 },
    },
  ],
  bronto: [
    {
      id: 'bronto_titan',
      baseSubspecies: 'bronto',
      pathSlot: 'path_a',
      name: 'Brachiosaurus Altithorax',
      title: 'Sky-Grazer Colossus (Path A)',
      description: 'Colossal pneumatic skeleton and towering neck granting immense vitality and stomp power.',
      accentColor: '#22c55e',
      glowColor: '#84cc16',
      statModifiers: { maxHealthMult: 1.40, maxStaminaMult: 1.18, speedMult: 1.04, biteForceMult: 1.22, boneDensityMult: 1.35, sizeBonus: 0.42 },
    },
    {
      id: 'bronto_seismo',
      baseSubspecies: 'bronto',
      pathSlot: 'path_b',
      name: 'Seismosaurus Tremor',
      title: 'Earth-Shaker Sovereign (Path B)',
      description: 'Whip-tailed sauropod titan radiating ground tremors and sustained herd endurance.',
      accentColor: '#14b8a6',
      glowColor: '#06b6d4',
      statModifiers: { maxHealthMult: 1.26, maxStaminaMult: 1.32, speedMult: 1.12, biteForceMult: 1.30, boneDensityMult: 1.24, sizeBonus: 0.36 },
    },
  ],
};

// Flat catalog of all bespoke character skills for global lookup compatibility
export const ANCIENT_SKILL_TREE_CATALOG: AncientSkillSpec[] = ALL_ANCIENT_SKILLS_CATALOG;

export function getAncientSkillById(skillId: string): AncientSkillSpec | null {
  return lookupAncientSkillById(skillId);
}

/**
 * Checks whether a dinosaur has unlocked a specific Ancient Skill ID OR any character-unique
 * Ancient Skill carrying the given `mechanicTag` (e.g., 'combat_crushing_lock', 'roar_infrasonic_tremor').
 */
export function hasAncientSkill(dino: Partial<Dino> | null | undefined, skillIdOrTag: string): boolean {
  if (!dino || !Array.isArray(dino.unlockedAncientSkills) || dino.unlockedAncientSkills.length === 0) {
    return false;
  }
  if (dino.unlockedAncientSkills.includes(skillIdOrTag)) {
    return true;
  }
  for (const unlockedId of dino.unlockedAncientSkills) {
    const spec = lookupAncientSkillById(unlockedId);
    if (spec && spec.mechanicTags.includes(skillIdOrTag)) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves all unlocked Ancient Skill specs on `dino` matching either an exact `skillId` or a `mechanicTag`.
 */
export function getMatchingUnlockedSkills(
  dino: Partial<Dino> | null | undefined,
  skillIdOrTag: string
): AncientSkillSpec[] {
  if (!dino || !Array.isArray(dino.unlockedAncientSkills) || dino.unlockedAncientSkills.length === 0) {
    return [];
  }
  const matched: AncientSkillSpec[] = [];
  for (const unlockedId of dino.unlockedAncientSkills) {
    const spec = lookupAncientSkillById(unlockedId);
    if (!spec) continue;
    if (spec.id === skillIdOrTag || spec.mechanicTags.includes(skillIdOrTag)) {
      matched.push(spec);
    }
  }
  return matched;
}

export function getEvolvedSubspeciesOptions(subspecies?: string | null): [EvolvedSubspeciesSpec, EvolvedSubspeciesSpec] {
  const key = normalizeBaseSubspecies(subspecies);
  return EVOLVED_SUBSPECIES_CATALOG[key] || EVOLVED_SUBSPECIES_CATALOG.rex;
}

export function getEvolvedSubspeciesById(id?: string | null): EvolvedSubspeciesSpec | null {
  if (!id) return null;
  for (const pair of Object.values(EVOLVED_SUBSPECIES_CATALOG)) {
    if (pair[0].id === id) return pair[0];
    if (pair[1].id === id) return pair[1];
  }
  return null;
}

export function isAncientOneDino(d: Dino): boolean {
  if (!d) return false;
  if (d.tier === 'ancient') return true;
  const maxAge = d.maxAge || 20000;
  return (d.age || 0) >= maxAge;
}

export function getGroupKeyForDino(d: Dino): string {
  if (d.packId) return `pack:${d.packId}`;
  return `sub:${d.subspecies}`;
}

export interface SpiritWorldState {
  dinos: Dino[];
  nests?: any[];
  groupSpirit?: Record<
    string,
    {
      current: number;
      max: number;
      level: number;
      unlockedSubspecies: string[];
    }
  >;
}

export function getGroupSpiritEntry(state: SpiritWorldState, d: Dino): {
  current: number;
  max: number;
  level: number;
  unlockedSubspecies: string[];
  ancientCount: number;
  groupSize: number;
} {
  if (!state.groupSpirit) {
    state.groupSpirit = {};
  }
  const key = getGroupKeyForDino(d);
  const groupMembers = state.dinos.filter(
    (m) => (m.health || 0) > 0 && (d.packId ? m.packId === d.packId : m.subspecies === d.subspecies)
  );
  const ancientCount = groupMembers.filter(isAncientOneDino).length;
  const groupSize = Math.max(1, groupMembers.length);

  if (!state.groupSpirit[key]) {
    state.groupSpirit[key] = {
      current: d.groupSpirit || 0,
      max: 100,
      level: d.groupSpiritLevel || 0,
      unlockedSubspecies: d.evolvedSubspeciesId ? [d.evolvedSubspeciesId] : [],
    };
  }
  const entry = state.groupSpirit[key];
  return {
    ...entry,
    ancientCount,
    groupSize,
  };
}

export function addGroupSpirit(
  state: SpiritWorldState,
  sourceDino: Dino,
  baseAmount: number,
  reasonLabel: string,
  onCombatText?: (x: number, y: number, text: string, color: string) => void
): number {
  if (!state.groupSpirit) {
    state.groupSpirit = {};
  }
  const key = getGroupKeyForDino(sourceDino);
  const groupMembers = state.dinos.filter(
    (m) => (m.health || 0) > 0 && (sourceDino.packId ? m.packId === sourceDino.packId : m.subspecies === sourceDino.subspecies)
  );
  const groupSize = Math.max(1, groupMembers.length);
  const ancientCount = groupMembers.filter(isAncientOneDino).length;

  const groupBonusMult = 1 + Math.min(1.5, (groupSize - 1) * 0.15 + Math.max(0, ancientCount - 1) * 0.20);
  const finalGain = Math.max(1, Math.round(baseAmount * groupBonusMult));

  if (!state.groupSpirit[key]) {
    state.groupSpirit[key] = {
      current: 0,
      max: 100,
      level: 0,
      unlockedSubspecies: [],
    };
  }

  const entry = state.groupSpirit[key];
  const prevSpirit = entry.current;
  entry.current = Math.min(entry.max, entry.current + finalGain);
  let leveledUpSpirit = false;
  if (entry.current >= entry.max && prevSpirit < entry.max) {
    entry.level = (entry.level || 0) + 1;
    leveledUpSpirit = true;
  }

  for (const member of groupMembers) {
    member.groupSpirit = entry.current;
    member.groupSpiritMax = entry.max;
    member.groupSpiritLevel = entry.level;
    if (isAncientOneDino(member)) {
      if (member.ancientSkillPoints === undefined) {
        member.ancientSkillPoints = 2;
      }
      if (leveledUpSpirit) {
        member.ancientSkillPoints = (member.ancientSkillPoints || 0) + 1;
      }
    }
    if (entry.current >= entry.max && isAncientOneDino(member) && !member.evolvedSubspeciesId && !member.spiritEvolutionTargetId) {
      member.spiritEvolutionReady = true;
    }
  }

  if (onCombatText) {
    onCombatText(
      sourceDino.x,
      sourceDino.y - 0.8,
      `+${finalGain} SPIRIT (${reasonLabel})`,
      '#c084fc'
    );
  }

  return finalGain;
}

export function syncDinoGroupSpirit(state: SpiritWorldState, d: Dino): void {
  const info = getGroupSpiritEntry(state, d);
  d.groupSpirit = info.current;
  d.groupSpiritMax = info.max;
  d.groupSpiritLevel = info.level;
  if (isAncientOneDino(d) && d.ancientSkillPoints === undefined) {
    d.ancientSkillPoints = 2;
  }
  if (info.current >= info.max && isAncientOneDino(d) && !d.evolvedSubspeciesId && !d.spiritEvolutionTargetId) {
    d.spiritEvolutionReady = true;
  }
}

/**
 * Returns ONLY the bespoke 21-skill Ancient One Skill Tree tailored exclusively to this character's
 * paleobiology, anatomy, attack bone (Head vs Tail), and Evolved Sub-Species paths.
 */
export function getAncientSkillsForDino(d: Partial<Dino> | null | undefined): Array<
  AncientSkillSpec & {
    isUnlocked: boolean;
    prereqMet: boolean;
    isSpeciesCompatible: boolean;
    isRecommendedForSubspecies: boolean;
    canAfford: boolean;
    canUnlockNow: boolean;
    lockReason?: string;
    objectiveProgress: number;
    objectiveCompleted: boolean;
  }
> {
  const unlocked = Array.isArray(d?.unlockedAncientSkills) ? d!.unlockedAncientSkills! : [];
  const baseKey = normalizeBaseSubspecies(d?.subspecies);
  const speciesTree = getSkillTreeForBaseSubspecies(baseKey);
  const isAncient = Boolean(d && (d.tier === 'ancient' || (d.age || 0) >= (d.maxAge || 20000)));
  const skillPts = Number(d?.ancientSkillPoints ?? (isAncient ? 2 : 0));
  const spiritVal = Number(d?.groupSpirit || 0);
  const progressMap = d?.skillObjectiveProgress || {};
  const completedList = Array.isArray(d?.completedSkillObjectives) ? d!.completedSkillObjectives! : [];

  return speciesTree.map((skill) => {
    const isUnlocked = unlocked.includes(skill.id);
    const prereqMet =
      skill.prerequisiteIds.length === 0 ||
      skill.prerequisiteIds.some((reqId) => unlocked.includes(reqId));
    const isSpeciesCompatible = true;
    const isRecommendedForSubspecies = true;
    const canAfford = skillPts >= skill.pointCost || spiritVal >= skill.spiritCost;
    const canUnlockNow = isAncient && !isUnlocked && prereqMet && canAfford;

    let lockReason: string | undefined;
    if (!isAncient) {
      lockReason = 'Requires Ancient One Stage (100% Elder)';
    } else if (!prereqMet) {
      const prereqNames = skill.prerequisiteIds
        .map((id) => getAncientSkillById(id)?.name || id)
        .join(' or ');
      lockReason = `Requires Tier ${skill.tier - 1}: ${prereqNames}`;
    } else if (!canAfford) {
      lockReason = `Requires ${skill.pointCost} Skill Pt or ${skill.spiritCost} Group Spirit`;
    }

    const rawProg = Number(progressMap[skill.id] || 0);
    const objectiveCompleted = completedList.includes(skill.id) || rawProg >= skill.nestObjective.goal;
    const objectiveProgress = Math.min(skill.nestObjective.goal, rawProg);

    return {
      ...skill,
      isUnlocked,
      prereqMet,
      isSpeciesCompatible,
      isRecommendedForSubspecies,
      canAfford,
      canUnlockNow,
      lockReason,
      objectiveProgress,
      objectiveCompleted,
    };
  });
}

/**
 * Unlocks a skill node in the character's unique Ancient One Skill Tree.
 * Applies immediate stat/path bonuses based on the skill's `mechanicTags` and activates its Nest Objective.
 */
export function unlockAncientSkill(
  state: SpiritWorldState,
  d: Dino,
  skillId: string,
  onCombatText?: (x: number, y: number, text: string, color: string) => void
): { ok: boolean; reason?: string; skill?: AncientSkillSpec } {
  syncDinoGroupSpirit(state, d);
  if (!isAncientOneDino(d)) {
    return { ok: false, reason: 'Requires Ancient One Stage' };
  }
  const skill = getAncientSkillById(skillId);
  if (!skill) {
    return { ok: false, reason: 'Unknown Ancient Skill' };
  }
  const dinoKey = normalizeBaseSubspecies(d.subspecies);
  if (skill.subspeciesKey !== dinoKey) {
    return { ok: false, reason: `Exclusive to ${skill.subspeciesKey}` };
  }
  if (!d.unlockedAncientSkills) {
    d.unlockedAncientSkills = [];
  }
  if (d.unlockedAncientSkills.includes(skill.id)) {
    return { ok: false, reason: 'Skill already unlocked' };
  }

  const prereqMet =
    skill.prerequisiteIds.length === 0 ||
    skill.prerequisiteIds.some((reqId) => d.unlockedAncientSkills!.includes(reqId));
  if (!prereqMet) {
    return { ok: false, reason: 'Prerequisite skill not yet unlocked' };
  }

  const info = getGroupSpiritEntry(state, d);
  const availPts = Number(d.ancientSkillPoints ?? 0);
  if (availPts >= skill.pointCost) {
    d.ancientSkillPoints = Math.max(0, availPts - skill.pointCost);
  } else if (info.current >= skill.spiritCost) {
    const key = getGroupKeyForDino(d);
    if (state.groupSpirit && state.groupSpirit[key]) {
      state.groupSpirit[key].current = Math.max(0, state.groupSpirit[key].current - skill.spiritCost);
      const updatedSpirit = state.groupSpirit[key].current;
      for (const member of state.dinos) {
        if ((member.health || 0) > 0 && (d.packId ? member.packId === d.packId : member.subspecies === d.subspecies)) {
          member.groupSpirit = updatedSpirit;
        }
      }
    }
  } else {
    return { ok: false, reason: `Need ${skill.pointCost} Skill Pt or ${skill.spiritCost} Spirit` };
  }

  d.unlockedAncientSkills.push(skill.id);
  if (!d.skillObjectiveProgress) {
    d.skillObjectiveProgress = {};
  }
  if (d.skillObjectiveProgress[skill.id] === undefined) {
    d.skillObjectiveProgress[skill.id] = 0;
  }

  if (skill.evolutionPath === 'path_a' || skill.evolutionPath === 'path_b') {
    d.ancientEvolutionPath = skill.evolutionPath;
  }

  const tags = skill.mechanicTags;
  if (tags.includes('evo_titan_osteoderms')) {
    d.armorDensity = Number(Math.min(2.2, (d.armorDensity || 1.0) * 1.25).toFixed(2));
    d.boneDensity = Number(Math.min(2.2, (d.boneDensity || 1.0) * 1.15).toFixed(2));
  }
  if (tags.includes('evo_sixth_sense_olfaction')) {
    d.olfactoryReceptor = Number(Math.min(2.4, (d.olfactoryReceptor || 1.15) * 1.35).toFixed(2));
  }
  if (tags.includes('roar_crest_resonance')) {
    d.vocalCordResonance = Number(Math.min(2.6, (d.vocalCordResonance || 1.0) * 1.25).toFixed(2));
  }
  if (tags.includes('evo_thermal_soar')) {
    d.maxStamina = Math.round((d.maxStamina || 100) * 1.18);
    d.stamina = Math.min(d.maxStamina, (d.stamina || 100) + 20);
  }
  if (tags.includes('evo_aquatic_hydrofoil')) {
    d.turningAgility = Number(Math.min(2.3, (d.turningAgility || 1.0) * 1.15).toFixed(2));
  }
  if (tags.includes('nest_spirit_conduit')) {
    const stAny = state as any;
    if (d.packId) {
      if (!stAny.packCapBoosts) stAny.packCapBoosts = {};
      stAny.packCapBoosts[d.packId] = (stAny.packCapBoosts[d.packId] || 0) + 1;
    }
  }
  if (tags.includes('evo_path_sovereign_awakening') || tags.includes('evo_path_phantom_awakening')) {
    const isPathA = tags.includes('evo_path_sovereign_awakening');
    const pair = getEvolvedSubspeciesOptions(d.subspecies);
    const targetSpec = isPathA ? pair[0] : pair[1];
    if (targetSpec) {
      d.spiritEvolutionTargetId = targetSpec.id;
      d.evolvedSubspeciesId = targetSpec.id;
      d.evolvedSubspeciesName = targetSpec.name;
      d.evolvedSubspeciesTitle = targetSpec.title;
      d.spiritEvolutionProgress = Math.max(20, d.spiritEvolutionProgress || 0);
      d.spiritEvolutionReady = false;
      if (!d.preEvolutionBaseStats) {
        d.preEvolutionBaseStats = {
          maxHealth: d.maxHealth || 150,
          maxStamina: d.maxStamina || 100,
          speed: d.speed || 0.04,
          biteForce: d.biteForce || 25,
          boneDensity: d.boneDensity || 1.0,
          size: d.size || 2.0,
        };
      }
      if (isPathA) {
        d.maxHealth = Math.round((d.maxHealth || 150) * 1.15);
        d.health = Math.min(d.maxHealth, (d.health || 150) + Math.round(d.maxHealth * 0.15));
        d.damage = Math.round((d.damage || 24) * 1.15);
      } else {
        d.maxStamina = Math.round((d.maxStamina || 100) * 1.20);
        d.stamina = Math.min(d.maxStamina, (d.stamina || 100) + 25);
        d.turningAgility = Number(Math.min(2.2, (d.turningAgility || 1.0) * 1.20).toFixed(2));
      }
      if ((d.spiritEvolutionProgress || 0) >= 100) {
        d.skillObjectiveProgress[skill.id] = 1;
      }
    }
  }

  if (onCombatText) {
    onCombatText(
      d.x,
      d.y - 1.05,
      `${skill.icon} SKILL UNLOCKED: ${skill.name.toUpperCase()}!`,
      '#34d399'
    );
  }

  return { ok: true, skill };
}

/**
 * Advances the dynamic Nest Objective(s) associated with an unlocked Ancient Skill ID OR `mechanicTag`.
 * When an objective reaches its goal, awards +8% Nest EXP, +2 DNA Shards, +15 Group Spirit, and +1 Ancient Skill Point!
 */
export function advanceAncientSkillObjective(
  state: SpiritWorldState,
  d: Dino,
  skillIdOrTag: string,
  amount = 1,
  onCombatText?:
    | ((x: number, y: number, text: string, color: string) => void)
    | ((text: string, color: string) => void)
): boolean {
  const matchedSkills = getMatchingUnlockedSkills(d, skillIdOrTag);
  if (matchedSkills.length === 0) return false;

  if (!d.skillObjectiveProgress) {
    d.skillObjectiveProgress = {};
  }
  if (!d.completedSkillObjectives) {
    d.completedSkillObjectives = [];
  }

  const emitText = (yOffset: number, text: string, color: string) => {
    if (!onCombatText) return;
    if (onCombatText.length <= 2) {
      (onCombatText as (text: string, color: string) => void)(text, color);
    } else {
      (onCombatText as (x: number, y: number, text: string, color: string) => void)(
        d.x,
        d.y + yOffset,
        text,
        color
      );
    }
  };

  let completedAny = false;
  for (const skill of matchedSkills) {
    if (d.completedSkillObjectives.includes(skill.id)) continue;

    const prev = Number(d.skillObjectiveProgress[skill.id] || 0);
    const next = Math.min(skill.nestObjective.goal, prev + amount);
    d.skillObjectiveProgress[skill.id] = next;

    if (next >= skill.nestObjective.goal) {
      d.completedSkillObjectives.push(skill.id);
      d.ancientSkillPoints = (d.ancientSkillPoints || 0) + 1;
      d.dnaShardsHarvested = (d.dnaShardsHarvested || 0) + 2;
      d.nestCoopScore = Math.min(100, (d.nestCoopScore || 0) + 8);

      const packNest = (state.nests || []).find(
        (n) => (d.packId && n.packId === d.packId) || (!n.subspecies || n.subspecies === d.subspecies)
      );
      if (packNest) {
        packNest.nestExp = Math.min(100, (packNest.nestExp || 0) + 8);
      }

      addGroupSpirit(state, d, 15, `${skill.name} Objective`);

      emitText(
        -1.15,
        `🏆 SKILL OBJECTIVE COMPLETE: ${skill.name.toUpperCase()} (+8% NEST EXP · +1 SKILL PT)!`,
        '#fbbf24'
      );
      completedAny = true;
    } else if (next > prev) {
      emitText(
        -0.95,
        `${skill.icon} ${skill.nestObjective.shortHudLabel}: ${next}/${skill.nestObjective.goal}`,
        '#38bdf8'
      );
    }
  }
  return completedAny;
}

export function getActiveSkillNestObjectives(d: Partial<Dino> | null | undefined): Array<{
  id: string;
  skillId: string;
  label: string;
  amountText: string;
  pct: number;
  completed: boolean;
  textColor: string;
  badgeColor: string;
  barColor: string;
}> {
  if (!d || !Array.isArray(d.unlockedAncientSkills) || d.unlockedAncientSkills.length === 0) {
    return [];
  }
  const progressMap = d.skillObjectiveProgress || {};
  const completedList = Array.isArray(d.completedSkillObjectives) ? d.completedSkillObjectives : [];

  const results: Array<{
    id: string;
    skillId: string;
    label: string;
    amountText: string;
    pct: number;
    completed: boolean;
    textColor: string;
    badgeColor: string;
    barColor: string;
  }> = [];

  for (const skillId of d.unlockedAncientSkills) {
    const skill = getAncientSkillById(skillId);
    if (!skill) continue;
    const goal = Math.max(1, skill.nestObjective.goal);
    const done = Math.min(goal, Number(progressMap[skillId] || 0));
    const completed = completedList.includes(skillId) || done >= goal;
    const pct = Math.min(100, Math.round((done / goal) * 100));

    const colorTheme =
      skill.category === 'nest'
        ? { textColor: 'text-emerald-200 font-bold', badgeColor: 'text-emerald-300', barColor: 'bg-emerald-400' }
        : skill.category === 'roar'
          ? { textColor: 'text-amber-200 font-bold', badgeColor: 'text-amber-300', barColor: 'bg-amber-400' }
          : skill.category === 'combat'
            ? { textColor: 'text-rose-200 font-bold', badgeColor: 'text-rose-300', barColor: 'bg-rose-400' }
            : { textColor: 'text-purple-200 font-bold', badgeColor: 'text-purple-300', barColor: 'bg-purple-400' };

    results.push({
      id: `skill_obj_${skill.id}`,
      skillId: skill.id,
      label: `${skill.nestObjective.shortHudLabel} (${done}/${goal})`,
      amountText: `${done}/${goal}`,
      pct,
      completed,
      ...colorTheme,
    });
  }

  return results;
}

export function selectEvolvedSubspecies(
  state: SpiritWorldState,
  d: Dino,
  targetSubspeciesId: string,
  onCombatText?: (x: number, y: number, text: string, color: string) => void
): boolean {
  if (!isAncientOneDino(d)) return false;
  const spec = getEvolvedSubspeciesById(targetSubspeciesId);
  if (!spec || spec.baseSubspecies !== normalizeBaseSubspecies(d.subspecies)) return false;

  const info = getGroupSpiritEntry(state, d);
  const alreadyUnlockedByGroup = info.unlockedSubspecies.includes(targetSubspeciesId);
  if (info.current < info.max && !alreadyUnlockedByGroup && !d.spiritEvolutionReady) {
    return false;
  }

  const key = getGroupKeyForDino(d);
  if (state.groupSpirit && state.groupSpirit[key]) {
    if (!alreadyUnlockedByGroup) {
      const groupReduction = Math.min(30, (info.groupSize - 1) * 10);
      state.groupSpirit[key].current = Math.max(0, state.groupSpirit[key].current - (55 - groupReduction));
      state.groupSpirit[key].unlockedSubspecies.push(targetSubspeciesId);
    }
  }

  d.spiritEvolutionTargetId = spec.id;
  d.evolvedSubspeciesId = spec.id;
  d.evolvedSubspeciesName = spec.name;
  d.evolvedSubspeciesTitle = spec.title;
  d.ancientEvolutionPath = spec.pathSlot;
  d.spiritEvolutionProgress = Math.max(5, d.spiritEvolutionProgress || 0);
  d.spiritEvolutionReady = false;
  d.ancientSkillPoints = (d.ancientSkillPoints ?? 2) + 1;

  if (!d.preEvolutionBaseStats) {
    d.preEvolutionBaseStats = {
      maxHealth: d.maxHealth || 150,
      maxStamina: d.maxStamina || 100,
      speed: d.speed || 0.04,
      biteForce: d.biteForce || 25,
      boneDensity: d.boneDensity || 1.0,
      size: d.size || 2.0,
    };
  }

  const groupMembers = state.dinos.filter(
    (m) => (m.health || 0) > 0 && (d.packId ? m.packId === d.packId : m.subspecies === d.subspecies)
  );
  const currentSpirit = state.groupSpirit?.[key]?.current ?? 0;
  for (const member of groupMembers) {
    member.groupSpirit = currentSpirit;
  }

  if (onCombatText) {
    onCombatText(d.x, d.y - 1.1, `AWAKENING: ${spec.name.toUpperCase()} (+1 SKILL PT)!`, spec.accentColor);
  }
  return true;
}

export function tickSpiritEvolutionGrowth(
  d: Dino,
  state: SpiritWorldState,
  onCombatText?: (x: number, y: number, text: string, color: string) => void
): void {
  syncDinoGroupSpirit(state, d);

  const specId = d.evolvedSubspeciesId || d.spiritEvolutionTargetId;
  if (!specId) return;

  const spec = getEvolvedSubspeciesById(specId);
  if (!spec) return;

  if (!d.preEvolutionBaseStats) {
    d.preEvolutionBaseStats = {
      maxHealth: d.maxHealth || 150,
      maxStamina: d.maxStamina || 100,
      speed: d.speed || 0.04,
      biteForce: d.biteForce || 25,
      boneDensity: d.boneDensity || 1.0,
      size: d.size || 2.0,
    };
  }

  const prevProgress = d.spiritEvolutionProgress || 0;
  if (prevProgress < 100) {
    const hasCapstoneBoost =
      hasAncientSkill(d, 'evo_path_sovereign_awakening') ||
      hasAncientSkill(d, 'evo_path_phantom_awakening');
    const step = hasCapstoneBoost ? 0.55 : 0.25;
    const nextProgress = Math.min(100, prevProgress + step);
    d.spiritEvolutionProgress = nextProgress;
    const t = nextProgress / 100;
    const base = d.preEvolutionBaseStats;

    const targetMaxHealth = Math.round(base.maxHealth * (1 + (spec.statModifiers.maxHealthMult - 1) * t));
    const healthDelta = targetMaxHealth - (d.maxHealth || base.maxHealth);
    d.maxHealth = targetMaxHealth;
    if (healthDelta > 0) {
      d.health = Math.min(d.maxHealth, (d.health || 0) + healthDelta);
    }

    d.maxStamina = Math.round(base.maxStamina * (1 + (spec.statModifiers.maxStaminaMult - 1) * t));
    d.speed = base.speed * (1 + (spec.statModifiers.speedMult - 1) * t);
    d.biteForce = Math.round(base.biteForce * (1 + (spec.statModifiers.biteForceMult - 1) * t));
    d.boneDensity = Number((base.boneDensity * (1 + (spec.statModifiers.boneDensityMult - 1) * t)).toFixed(2));

    if (prevProgress < 100 && nextProgress >= 100) {
      if (hasAncientSkill(d, 'evo_path_sovereign_awakening')) {
        advanceAncientSkillObjective(state, d, 'evo_path_sovereign_awakening', 1, onCombatText);
      }
      if (hasAncientSkill(d, 'evo_path_phantom_awakening')) {
        advanceAncientSkillObjective(state, d, 'evo_path_phantom_awakening', 1, onCombatText);
      }
      if (onCombatText) {
        onCombatText(d.x, d.y - 1.2, `SUB-SPECIES MATURED: ${spec.name.toUpperCase()}!`, spec.accentColor);
      }
    }
  }
}
