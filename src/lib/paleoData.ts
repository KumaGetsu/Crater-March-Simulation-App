import { PaleoData, SiteMarker } from "../types";

export interface DinosaurDatabaseEntry {
  name: string;
  summary: string;
  metadata: {
    threatLevel: string;
    threatScore: number;
    diet: string;
    packBehavior: string;
    integument: string;
    flight: string;
    osteologicalCompleteness: number;
  };
  metrics?: {
    massKg: number;
    lengthMeters: number;
    heightMeters: number;
    topSpeedKmh: number;
    biteForceNewtons: number;
    baseDamage: number;
    baseHealth: number;
    armorRating: number;
    subspeciesKey: string;
  };
  sites: {
    name: string;
    coordinates: { lat: number; lng: number };
    geologicalContext: { era: string; period: string; climate: string; age: string };
    inventory: { name: string; description: string; category: 'skull' | 'skeleton' | 'footprint' | 'environment' }[];
    stats: { label: string; value: string; subtext: string; iconType: 'era' | 'geology' | 'discovery' | 'status' }[];
  }[];
}

export const DINOSAUR_DB: DinosaurDatabaseEntry[] = [
  {
    name: "Tyrannosaurus Rex",
    summary: "The 'King of the Tyrant Lizards', T-Rex was an apex predator with one of the strongest bite forces in terrestrial history (~35,000–57,000 N). Its massive skull, fused nasal bones, and robust serrated teeth were capable of puncturing and shattering thick cortical bone. Adult specimens possessed extraordinary stereoscopic vision and an enlarged olfactory cortex.",
    metadata: {
      threatLevel: "APEX PREDATOR - EXTREME",
      threatScore: 5,
      diet: "Hypercarnivore / Osteophage",
      packBehavior: "Solitary / Pair Ambush",
      integument: "Scaly Epidermis with Sparse Filaments",
      flight: "None",
      osteologicalCompleteness: 85
    },
    metrics: {
      massKg: 8400,
      lengthMeters: 12.3,
      heightMeters: 3.9,
      topSpeedKmh: 27,
      biteForceNewtons: 57000,
      baseDamage: 32,
      baseHealth: 260,
      armorRating: 1.1,
      subspeciesKey: "Trex"
    },
    sites: [
      {
        name: "Hell Creek Formation, Montana",
        coordinates: { lat: 47.6097, lng: -106.9142 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Subtropical Floodplain", age: "66-68 Ma" },
        inventory: [
          { name: "FMNH PR2081 ('Sue')", description: "Most complete adult specimen with pristine cranial elements and articulated ribcage", category: "skeleton" },
          { name: "Rigid Fused Nasals", description: "Expanded rostral skull section resisting massive torsion forces during bite impact", category: "skull" },
          { name: "Ceratopsian Ilium Punctures", description: "Healed deep tooth scores in Triceratops pelvis confirming predatory engagement", category: "environment" },
          { name: "Philmont Scout Trackway", description: "Bipedal sub-cursorial footprints exhibiting heavy digit III penetration", category: "footprint" }
        ],
        stats: [
          { label: "Chronostratigraphy", value: "Maastrichtian", subtext: "Upper Cretaceous Boundary", iconType: "era" },
          { label: "Sedimentary Matrix", value: "Fluvial Sandstone", subtext: "Meandering River Systems", iconType: "geology" },
          { label: "Specimen Count", value: "50+ Excavations", subtext: "High Regional Abundance", iconType: "discovery" },
          { label: "Trophic Guild", value: "Apex Hunter", subtext: "Terminal Carnivore Niche", iconType: "status" }
        ]
      },
      {
        name: "Lance Formation, Wyoming",
        coordinates: { lat: 43.518, lng: -104.385 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Humid Coastal Plain", age: "66-69 Ma" },
        inventory: [
          { name: "BHI 3033 ('Stan')", description: "Exceptional preserved skull exhibiting intact stapes and braincase cast", category: "skull" },
          { name: "Bite Fracture Heals", description: "Pathological bone remodel on caudal vertebrae indicating intraspecific combat", category: "skeleton" }
        ],
        stats: [
          { label: "Lithology", value: "Mudstone Intercalation", subtext: "Low Energy Deposition", iconType: "geology" },
          { label: "Paleo-Latitude", value: "48° North", subtext: "Temperate/Warm Canopy", iconType: "era" }
        ]
      }
    ]
  },
  {
    name: "Triceratops",
    summary: "A colossal ceratopsian possessing a three-horned cranial battery and an expansive solid parietosquamosal frill. Triceratops possessed exceptionally dense compact bone in its rostrum and skull frill, engineered to withstand violent frontal collisions and lethal horn thrusts against apex predators.",
    metadata: {
      threatLevel: "HEAVILY DEFENDED - HIGH HAZARD",
      threatScore: 4,
      diet: "High-Fiber Herbivore / Low Browser",
      packBehavior: "Defensive Herd Cluster",
      integument: "Large Hexagonal Scales & Bony Knobs",
      flight: "None",
      osteologicalCompleteness: 90
    },
    metrics: {
      massKg: 7200,
      lengthMeters: 8.9,
      heightMeters: 2.9,
      topSpeedKmh: 24,
      biteForceNewtons: 18000,
      baseDamage: 28,
      baseHealth: 270,
      armorRating: 1.5,
      subspeciesKey: "Triceratops"
    },
    sites: [
      {
        name: "Hell Creek Formation, South Dakota",
        coordinates: { lat: 45.3675, lng: -102.5028 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Warm Temperate Fluvial", age: "66-68 Ma" },
        inventory: [
          { name: "YPM 1820 Holotype Cranium", description: "Complete three-dimensional horncore structure with keratin groove vascular canals", category: "skull" },
          { name: "Quarry Tri-Bone Bed", description: "Juvenile to mature herd association suggesting communal nesting and defense", category: "skeleton" },
          { name: "Substrate Step Tracks", description: "Quadrupedal prints demonstrating asymmetrical front-hind foot pressure dispersal", category: "footprint" }
        ],
        stats: [
          { label: "Frill Composition", value: "Solid Parietal", subtext: "No Fenestrae Perforations", iconType: "discovery" },
          { label: "Rearing Capability", value: "Quadrupedal Low", subtext: "Center of Mass on Forequarters", iconType: "status" },
          { label: "Stratigraphic Span", value: "Maastrichtian", subtext: "Hell Creek Upper Member", iconType: "era" }
        ]
      }
    ]
  },
  {
    name: "Stegosaurus",
    summary: "One of the most recognizable thyreophorans of the Late Jurassic, Stegosaurus featured paired osteoderm plates along its dorsal spine and four lethal terminal tail spikes known as the 'thagomizer'. Biomechanical finite-element modeling reveals the tail could deliver high-velocity strikes exceeding 1,200 Joules of localized puncture energy.",
    metadata: {
      threatLevel: "ARMORED HERBIVORE - LETHAL COUNTER",
      threatScore: 4,
      diet: "Low-Browsing Herbivore / Cycads",
      packBehavior: "Loose Dynamic Herd",
      integument: "Pebbled Scales & Dermal Throat Scutes",
      flight: "None",
      osteologicalCompleteness: 82
    },
    metrics: {
      massKg: 4500,
      lengthMeters: 7.5,
      heightMeters: 2.8,
      topSpeedKmh: 15,
      biteForceNewtons: 4200,
      baseDamage: 25,
      baseHealth: 230,
      armorRating: 1.35,
      subspeciesKey: "Stegosaurus"
    },
    sites: [
      {
        name: "Morrison Formation, Colorado",
        coordinates: { lat: 39.6536, lng: -105.1911 },
        geologicalContext: { era: "Mesozoic", period: "Late Jurassic", climate: "Semi-Arid Savanna", age: "150-155 Ma" },
        inventory: [
          { name: "DMNH 2818 ('Sophie')", description: "Over 85% complete articulated skeleton displaying pristine dorsal plate orientation", category: "skeleton" },
          { name: "Thagomizer Spike Array", description: "Four 60cm bone spikes showing puncture wear consistent with Allosaurus pelvis wounds", category: "skeleton" },
          { name: "Small Endocranial Cast", description: "Elongated braincase illustrating high olfactory lobe development", category: "skull" }
        ],
        stats: [
          { label: "Geological Horizon", value: "Brushy Basin Member", subtext: "Smectite Rich Mudstones", iconType: "geology" },
          { label: "Plate Function", value: "Thermoregulation", subtext: "Extensive Vascular Grooves", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Ankylosaurus",
    summary: "The ultimate biological tank of the Cretaceous. Ankylosaurus possessed a continuous carapace of interlocking osteoderms fused into dermal plates, cranial hornlets shielding its eyes, and a massive distal tail club composed of modified fused vertebrae and ossified tendons that could generate bone-breaking impact force.",
    metadata: {
      threatLevel: "FORTIFIED TANK - SEVERE RETALIATION",
      threatScore: 4,
      diet: "Low Herbivore / Fibrous Ferns & Roots",
      packBehavior: "Solitary / Small Cohort",
      integument: "Dense Osteoderm Carapace & Knobs",
      flight: "None",
      osteologicalCompleteness: 75
    },
    metrics: {
      massKg: 5200,
      lengthMeters: 7.0,
      heightMeters: 1.7,
      topSpeedKmh: 12,
      biteForceNewtons: 6500,
      baseDamage: 26,
      baseHealth: 280,
      armorRating: 1.8,
      subspeciesKey: "Ankylosaurus"
    },
    sites: [
      {
        name: "Scollard Formation, Alberta",
        coordinates: { lat: 51.9861, lng: -112.8533 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Wet Lowland Forest", age: "66-67 Ma" },
        inventory: [
          { name: "AMNH 5214 Tail Club", description: "Massive twin major osteoderm globes anchoring to terminal handle vertebrae", category: "skeleton" },
          { name: "Cranial Armor Shield", description: "Fused dermal plates over skull roofing elements and triangular squamosal horns", category: "skull" }
        ],
        stats: [
          { label: "Armor Resilience", value: "Composite Osteoderm", subtext: "Cancellous Core with Compact Cortex", iconType: "discovery" },
          { label: "Center of Gravity", value: "Ultra-Low", subtext: "Extremely Resilient to Flipping", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Carnotaurus",
    summary: "Known as 'The Cheetah of the Cretaceous', Carnotaurus was a lightly-built abelisaurid predator adapted for high-speed pursuit sprints. Its caudofemoralis longus muscle was the largest in proportion of any known terrestrial animal, providing explosive acceleration, while its skull bore two prominent supraorbital horns.",
    metadata: {
      threatLevel: "PURSUIT PREDATOR - HIGH VELOCITY",
      threatScore: 4,
      diet: "Active Carnivore / Fast Prey Specialist",
      packBehavior: "Pack Flanker / Solo Pursuit",
      integument: "Scaly Skin with Raised Non-Overlapping Scutes",
      flight: "None",
      osteologicalCompleteness: 88
    },
    metrics: {
      massKg: 1850,
      lengthMeters: 7.8,
      heightMeters: 2.9,
      topSpeedKmh: 48,
      biteForceNewtons: 14000,
      baseDamage: 22,
      baseHealth: 160,
      armorRating: 1.0,
      subspeciesKey: "Carnotaurus"
    },
    sites: [
      {
        name: "La Colonia Formation, Patagonia",
        coordinates: { lat: -43.1500, lng: -67.7500 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Estuarine Coastal Marsh", age: "71-72 Ma" },
        inventory: [
          { name: "MACN-CH 894 Holotype", description: "Nearly entire skeleton with unprecedented extensive soft-tissue dermal impressions", category: "skeleton" },
          { name: "Short Deep Snout & Horns", description: "Hyper-compacted skull engineered for fast kinetic slashing bites", category: "skull" }
        ],
        stats: [
          { label: "Sprint Physiology", value: "Hypertrophied Caudofemoralis", subtext: "Highest Recorded Sprint Thrust", iconType: "status" },
          { label: "Forelimb Vestige", value: "Reduced 4-Digit", subtext: "Non-Functional Forelimbs", iconType: "discovery" }
        ]
      }
    ]
  },
  {
    name: "Spinosaurus",
    summary: "The longest known predatory dinosaur, Spinosaurus was a specialized semi-aquatic giant featuring an elongated crocodile-like snout with conical unserrated teeth, neurovascular sensory pits for water vibrations, dense pachyostotic bones for buoyancy control, and a 1.8-meter tall dorsal sail.",
    metadata: {
      threatLevel: "SEMI-AQUATIC TITAN - EXTREME",
      threatScore: 5,
      diet: "Piscivore & Opportunistic Megapredator",
      packBehavior: "Solitary Aquatic Ambush",
      integument: "Hydrodynamic Smooth Scales",
      flight: "None",
      osteologicalCompleteness: 68
    },
    metrics: {
      massKg: 9200,
      lengthMeters: 14.5,
      heightMeters: 4.2,
      topSpeedKmh: 22,
      biteForceNewtons: 22000,
      baseDamage: 27,
      baseHealth: 250,
      armorRating: 1.15,
      subspeciesKey: "Spinosaurus"
    },
    sites: [
      {
        name: "Bahariya Formation, Western Desert, Egypt",
        coordinates: { lat: 28.3553, lng: 28.9486 },
        geologicalContext: { era: "Mesozoic", period: "Cenomanian (Cretaceous)", climate: "Tidal Mangrove Swamp", age: "95-100 Ma" },
        inventory: [
          { name: "Paddle-Like Caudal Tail", description: "Deep fin-like tail spines demonstrating active propulsion through water columns", category: "skeleton" },
          { name: "Rostral Neurovascular Foramina", description: "Sensory pores identical to modern crocodilians detecting aquatic prey pulses", category: "skull" }
        ],
        stats: [
          { label: "Bone Density", value: "Pachyostosis", subtext: "Ballast for Subsurface Swimming", iconType: "geology" },
          { label: "Sail Height", value: "1.8 Meters", subtext: "Neural Spine Display & Hydrodynamics", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Plesiosaurus",
    summary: "An iconic marine reptile of the Early Jurassic with an elongated flexible neck, compact barrel-shaped body, and four large hydrofoil flippers. Plesiosaurus used underwater flight propulsion similar to sea turtles, ambushing fast pelagic fish and belemnites with needle-sharp interlocking teeth.",
    metadata: {
      threatLevel: "AQUATIC HUNTER - MODERATE",
      threatScore: 3,
      diet: "Pelagic Piscivore / Cephalopods",
      packBehavior: "Pelagic Pod / Solitary",
      integument: "Smooth Hydrodynamic Skin",
      flight: "Subaquatic Flight (Flipper Propulsion)",
      osteologicalCompleteness: 92
    },
    metrics: {
      massKg: 1400,
      lengthMeters: 3.5,
      heightMeters: 1.1,
      topSpeedKmh: 28,
      biteForceNewtons: 7500,
      baseDamage: 16,
      baseHealth: 170,
      armorRating: 1.0,
      subspeciesKey: "Plesiosaurus"
    },
    sites: [
      {
        name: "Blue Lias Formation, Lyme Regis, Dorset, UK",
        coordinates: { lat: 50.7250, lng: -2.9370 },
        geologicalContext: { era: "Mesozoic", period: "Early Jurassic", climate: "Warm Epicontinental Sea", age: "195-200 Ma" },
        inventory: [
          { name: "Mary Anning 1823 Holotype", description: "Complete articulated skeleton proving existence of long-necked marine reptiles", category: "skeleton" },
          { name: "Gastroliths Matrix", description: "Polished stomach stones utilized for gastric grinding and hydro-buoyancy trim", category: "environment" }
        ],
        stats: [
          { label: "Locomotion", value: "Four-Wing Hydrofoil", subtext: "Tandem Underwater Flight", iconType: "status" },
          { label: "Cervical Count", value: "40 Vertebrae", subtext: "Hyper-Elongated Flexible Neck", iconType: "discovery" }
        ]
      }
    ]
  },
  {
    name: "Pterodactylus",
    summary: "The pioneer pterosaur discovered in the Solnhofen limestone. Featuring long, narrow wings formed by a skin membrane supported by an extended fourth digit, lightweight hollow bones, and a slender beak with numerous fine teeth suited for snatching fish and aquatic invertebrates from lake surfaces.",
    metadata: {
      threatLevel: "AERIAL SCOUT - LOW HAZARD",
      threatScore: 2,
      diet: "Piscivore / Small Aquatic Prey",
      packBehavior: "Cliff Colony / Foraging Flock",
      integument: "Dense Pycnofibers (Proto-Feather Coat)",
      flight: "Powered Flapping & Thermal Soaring",
      osteologicalCompleteness: 96
    },
    metrics: {
      massKg: 28,
      lengthMeters: 0.9,
      heightMeters: 0.5,
      topSpeedKmh: 55,
      biteForceNewtons: 1500,
      baseDamage: 11,
      baseHealth: 95,
      armorRating: 0.9,
      subspeciesKey: "Pterodactylus"
    },
    sites: [
      {
        name: "Solnhofen Plattenkalk, Bavaria, Germany",
        coordinates: { lat: 48.8922, lng: 10.9934 },
        geologicalContext: { era: "Mesozoic", period: "Late Jurassic", climate: "Arid Island Archipelago", age: "150-152 Ma" },
        inventory: [
          { name: "Collini 1784 Lithographic Slab", description: "Pristine skeletal fossil with soft wing membrane imprint and tracheal rings", category: "skeleton" },
          { name: "Slender Dentition Beak", description: "Cone-shaped rostral teeth specialized for holding slippery prey", category: "skull" }
        ],
        stats: [
          { label: "Preservation Type", value: "Lagerstätte", subtext: "Hypersaline Anoxic Lagoon Basin", iconType: "geology" },
          { label: "Launch Dynamic", value: "Quadrupedal Vault", subtext: "Explosive Forelimb Ground Launch", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Pachycephalosaurus",
    summary: "The thick-headed lizard possessed a massive solid bone dome up to 25 cm (10 in) thick atop its cranium, surrounded by small bony spikes and knobs. While historically imagined for head-on ramming, micro-CT analysis demonstrates the dome redistributed flank-impact shockwaves to deter rivals and predators.",
    metadata: {
      threatLevel: "AGILE BIPEDAL RAMMER - MODERATE",
      threatScore: 3,
      diet: "Omnivorous / Leaves, Seeds, Insects",
      packBehavior: "Competitive Cohort / Herd",
      integument: "Pebbled Scales & Keratinous Horns",
      flight: "None",
      osteologicalCompleteness: 72
    },
    metrics: {
      massKg: 520,
      lengthMeters: 4.5,
      heightMeters: 1.6,
      topSpeedKmh: 35,
      biteForceNewtons: 5500,
      baseDamage: 15,
      baseHealth: 135,
      armorRating: 1.3,
      subspeciesKey: "Pachycephalosaurus"
    },
    sites: [
      {
        name: "Lance Formation, Niobrara County, Wyoming",
        coordinates: { lat: 43.1000, lng: -104.3000 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Warm Lowland River Plain", age: "66-68 Ma" },
        inventory: [
          { name: "Solid Cranial Dome", description: "Fibrolamellar bone architecture with healed osteomyelitis lesions from impacts", category: "skull" },
          { name: "Stiffened Caudal Tendons", description: "Ossified tail basket providing counter-balance during rapid turning agility", category: "skeleton" }
        ],
        stats: [
          { label: "Dome Thickness", value: "22-25 cm", subtext: "Solid Dense Dermal Bone", iconType: "discovery" },
          { label: "Impact Mechanics", value: "Flank Butting", subtext: "Lateral Absorptive Resilience", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Oviraptor",
    summary: "A bird-like, feathered theropod with a toothless, deeply curved keratin beak capable of tremendous crushing leverage. Oviraptor ('Egg Thief', a historical misnomer) was famously discovered brooding over its own clutch of eggs with outstretched wings, proving modern avian parental care originated in non-avian maniraptorans.",
    metadata: {
      threatLevel: "SWIFT MANIRAPTORAN - LOW/TACTICAL",
      threatScore: 2,
      diet: "Omnivore / Mollusks, Eggs, Small Prey, Seeds",
      packBehavior: "Devoted Pair / Maternal Brood",
      integument: "Pennaceous Feathers & Feathered Wings",
      flight: "None",
      osteologicalCompleteness: 94
    },
    metrics: {
      massKg: 42,
      lengthMeters: 1.8,
      heightMeters: 0.9,
      topSpeedKmh: 42,
      biteForceNewtons: 3200,
      baseDamage: 12,
      baseHealth: 90,
      armorRating: 0.95,
      subspeciesKey: "Oviraptor"
    },
    sites: [
      {
        name: "Djadokhta Formation, Flaming Cliffs, Gobi Desert",
        coordinates: { lat: 44.1500, lng: 103.7333 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Semi-Arid Sand Dunes & Oases", age: "71-75 Ma" },
        inventory: [
          { name: "AMNH 6517 Brooding Parent", description: "Articulated adult fossil positioned over circular egg clutch in nest posture", category: "skeleton" },
          { name: "Crushing Keratin Beak", description: "Short powerful jaw apparatus engineered for high mechanical clamp force", category: "skull" },
          { name: "Elongatoolithus Egg Clutch", description: "Paired concentric fossil eggs displaying micro-porous shell structure", category: "environment" }
        ],
        stats: [
          { label: "Parental Care", value: "Brooding confirmed", subtext: "Direct Body Warming of Clutch", iconType: "discovery" },
          { label: "Plumage Cover", value: "Pennaceous Wings", subtext: "Thermal Nest Shielding", iconType: "status" }
        ]
      }
    ]
  },
  {
    name: "Parasaurolophus",
    summary: "A large hadrosaurid noted for its dramatic backward-curving cranial crest containing internal acoustic resonance tubes. Bioacoustic simulations demonstrate that airflow forced through these nasal passages produced low-frequency infrasonic rumbles capable of penetrating miles of dense Cretaceous jungle.",
    metadata: {
      threatLevel: "ALERT HERBIVORE - LOW HAZARD",
      threatScore: 2,
      diet: "High-Efficiency Herbivore / Conifer Needles",
      packBehavior: "Coordinated Vocalizing Herd",
      integument: "Fine Tuberculate Scales",
      flight: "None",
      osteologicalCompleteness: 88
    },
    metrics: {
      massKg: 3800,
      lengthMeters: 9.5,
      heightMeters: 3.2,
      topSpeedKmh: 28,
      biteForceNewtons: 8500,
      baseDamage: 18,
      baseHealth: 210,
      armorRating: 1.1,
      subspeciesKey: "Parasaurolophus"
    },
    sites: [
      {
        name: "Dinosaur Park Formation, Alberta, Canada",
        coordinates: { lat: 50.7500, lng: -111.5000 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Coastal Plain & Swamps", age: "75-76 Ma" },
        inventory: [
          { name: "ROM 768 Holotype Crest", description: "Complete curved crest measuring 1.6m with undisturbed loop resonating passages", category: "skull" },
          { name: "Dental Battery Jaw", description: "Hundreds of interlocking grinding teeth continuously replacing worn crowns", category: "skull" }
        ],
        stats: [
          { label: "Acoustic Pitch", value: "30-100 Hz", subtext: "Infrasonic Resonance Capability", iconType: "status" },
          { label: "Gait Versatility", value: "Facultative Biped", subtext: "Grazing Quadruped / Running Biped", iconType: "discovery" }
        ]
      }
    ]
  },
  {
    name: "Ceratosaurus",
    summary: "A primitive medium-sized theropod of the Jurassic with a prominent nasal horn, small hornlets over each eye, and a row of small osteoderm scutes running down the midline of its back. Ceratosaurus had an unusually flexible torso and deep tail suited for hunting in riverine corridors.",
    metadata: {
      threatLevel: "RIVERINE AMBUSH PREDATOR - HIGH",
      threatScore: 4,
      diet: "Carnivore / Semi-Aquatic Fish & Dinosaurs",
      packBehavior: "Solitary / Opportunistic Pair",
      integument: "Midline Osteoderm Scutes & Fine Scales",
      flight: "None",
      osteologicalCompleteness: 80
    },
    metrics: {
      massKg: 1000,
      lengthMeters: 6.2,
      heightMeters: 2.1,
      topSpeedKmh: 36,
      biteForceNewtons: 11000,
      baseDamage: 21,
      baseHealth: 155,
      armorRating: 1.1,
      subspeciesKey: "Ceratosaurus"
    },
    sites: [
      {
        name: "Morrison Formation, Cleveland-Lloyd Quarry, Utah",
        coordinates: { lat: 39.3242, lng: -110.6908 },
        geologicalContext: { era: "Mesozoic", period: "Late Jurassic", climate: "Seasonal River Basin", age: "152-154 Ma" },
        inventory: [
          { name: "USNM 4735 Holotype Cranium", description: "Intact skull with fused nasal horn core and prominent blade-like maxillary fangs", category: "skull" },
          { name: "Midline Dorsal Scutes", description: "Small oval osteoderms aligned along the vertebral column", category: "skeleton" }
        ],
        stats: [
          { label: "Blade Dentition", value: "Hyper-Elongated", subtext: "Deep Puncturing Maxillary Teeth", iconType: "status" },
          { label: "Aquatic Affinity", value: "Crocodilian-like Tail", subtext: "High Caudal Lateral Flexibility", iconType: "geology" }
        ]
      }
    ]
  },
  {
    name: "Tarbosaurus",
    summary: "The apex tyrannosaurid of Cretaceous Asia, closely related to Tyrannosaurus rex but featuring an even more rigid jaw mechanism, reduced forelimbs, and a slightly narrower skull adapted for slicing flesh from massive sauropods in open river basins.",
    metadata: {
      threatLevel: "APEX PREDATOR - EXTREME",
      threatScore: 5,
      diet: "Hypercarnivore / Sauropod Specialist",
      packBehavior: "Solitary / Family Group",
      integument: "Scaly Skin with Fine Reticula",
      flight: "None",
      osteologicalCompleteness: 86
    },
    metrics: {
      massKg: 5000,
      lengthMeters: 10.5,
      heightMeters: 3.5,
      topSpeedKmh: 30,
      biteForceNewtons: 44000,
      baseDamage: 30,
      baseHealth: 240,
      armorRating: 1.1,
      subspeciesKey: "Tarbosaurus"
    },
    sites: [
      {
        name: "Nemegt Formation, Omnogovi, Mongolia",
        coordinates: { lat: 43.5000, lng: 100.5000 },
        geologicalContext: { era: "Mesozoic", period: "Late Cretaceous", climate: "Seasonal Wet River Channel", age: "70 Ma" },
        inventory: [
          { name: "PIN 551-1 Skull", description: "Rigid fused skull roof and locked lower jaw minimizing lateral flexing during violent bites", category: "skull" },
          { name: "Sauropod Rib With Bite Marks", description: "Nemegtosaurus rib fragment bearing deep conical tooth punctures", category: "environment" }
        ],
        stats: [
          { label: "Jaw Rigidity", value: "Caudal Locking", subtext: "Engineered for Shearing Leverage", iconType: "status" },
          { label: "Geographical Niche", value: "Nemegt Basin Apex", subtext: "Dominant Asian Mega-Theropod", iconType: "era" }
        ]
      }
    ]
  },
  {
    name: "Acrocanthosaurus",
    summary: "A massive carcharodontosaurid predator distinguished by towering neural spines along its neck, back, and tail, anchoring powerful ridge muscles. Acrocanthosaurus used its serrated shark-like teeth to inflict catastrophic bleeding wounds on large herbivores.",
    metadata: {
      threatLevel: "APEX PREDATOR - EXTREME",
      threatScore: 5,
      diet: "Hypercarnivore / Massive Bleed Specialist",
      packBehavior: "Solitary / Coordinated Pack",
      integument: "Tough Dermal Scales",
      flight: "None",
      osteologicalCompleteness: 84
    },
    metrics: {
      massKg: 6200,
      lengthMeters: 11.5,
      heightMeters: 3.8,
      topSpeedKmh: 28,
      biteForceNewtons: 28000,
      baseDamage: 29,
      baseHealth: 245,
      armorRating: 1.12,
      subspeciesKey: "Acrocanthosaurus"
    },
    sites: [
      {
        name: "Antlers Formation, Atoka County, Oklahoma",
        coordinates: { lat: 34.3500, lng: -96.1500 },
        geologicalContext: { era: "Mesozoic", period: "Early Cretaceous", climate: "Tropical Coastal Plain", age: "110-115 Ma" },
        inventory: [
          { name: "NCSM 14345 ('Fran')", description: "Most complete skeleton known with fully preserved 50cm vertebral neural spines", category: "skeleton" },
          { name: "Paluxy River Trackways", description: "Fossilized chase sequence showing Acrocanthosaurus stalking a sauropod herd", category: "footprint" }
        ],
        stats: [
          { label: "Spine Purpose", value: "Muscular Ridge Anchor", subtext: "Absorbs Torsional Wrestling Stress", iconType: "discovery" },
          { label: "Bite Mechanism", value: "Flesh-Slicing Blade", subtext: "Enormous Hemorrhage Damage", iconType: "status" }
        ]
      }
    ]
  }
];

// Helper to look up a scientific database entry by species or subspecies
export function findPaleoEntry(subspeciesOrName?: string): DinosaurDatabaseEntry {
  if (!subspeciesOrName) return DINOSAUR_DB[0];
  const query = subspeciesOrName.toLowerCase().trim();

  // Direct name or key match
  const match = DINOSAUR_DB.find(entry => {
    const entryName = entry.name.toLowerCase();
    const entryKey = (entry.metrics?.subspeciesKey || '').toLowerCase();
    return entryName === query || entryKey === query || entryName.includes(query) || query.includes(entryKey);
  });

  if (match) return match;

  // Keyword heuristics
  if (query.includes('rex') || query.includes('tyran') || query.includes('t-rex')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Trex') || DINOSAUR_DB[0];
  }
  if (query.includes('tri') || query.includes('ceratop')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Triceratops') || DINOSAUR_DB[1];
  }
  if (query.includes('stego')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Stegosaurus') || DINOSAUR_DB[2];
  }
  if (query.includes('ankylo')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Ankylosaurus') || DINOSAUR_DB[3];
  }
  if (query.includes('carno')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Carnotaurus') || DINOSAUR_DB[4];
  }
  if (query.includes('spino')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Spinosaurus') || DINOSAUR_DB[5];
  }
  if (query.includes('plesio')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Plesiosaurus') || DINOSAUR_DB[6];
  }
  if (query.includes('ptero')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Pterodactylus') || DINOSAUR_DB[7];
  }
  if (query.includes('pachy')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Pachycephalosaurus') || DINOSAUR_DB[8];
  }
  if (query.includes('ovi') || query.includes('raptor')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Oviraptor') || DINOSAUR_DB[9];
  }
  if (query.includes('para')) {
    return DINOSAUR_DB.find(e => e.metrics?.subspeciesKey === 'Parasaurolophus') || DINOSAUR_DB[10];
  }

  // Fallback default
  return DINOSAUR_DB[0];
}

// Extract scientific default values for simulation spawning
export function getPaleoDefaults(subspeciesOrName?: string) {
  const entry = findPaleoEntry(subspeciesOrName);
  const m = entry.metrics || {
    massKg: 4000,
    lengthMeters: 8,
    heightMeters: 2.5,
    topSpeedKmh: 20,
    biteForceNewtons: 15000,
    baseDamage: 20,
    baseHealth: 200,
    armorRating: 1.0,
    subspeciesKey: "Trex"
  };

  return {
    name: entry.name,
    subspecies: m.subspeciesKey,
    summary: entry.summary,
    metadata: entry.metadata,
    metrics: m,
    sites: entry.sites,
    mass: m.massKg,
    topSpeed: m.topSpeedKmh * (24.0 / 30.0), // Scaled to simulation physics topSpeed units
    baseDamage: m.baseDamage,
    baseHealth: m.baseHealth,
    armorRating: m.armorRating,
    biteForce: m.biteForceNewtons,
    osteologicalCompleteness: entry.metadata.osteologicalCompleteness,
    threatScore: entry.metadata.threatScore,
    threatLevel: entry.metadata.threatLevel,
    diet: entry.metadata.diet,
    packBehavior: entry.metadata.packBehavior,
    integument: entry.metadata.integument
  };
}

// Calculate combat base damage calibrated by bite/strike force and mass
export function calculatePaleoBaseDamage(attackerSubspeciesOrName?: string, tier: string = 'adult'): number {
  const defaults = getPaleoDefaults(attackerSubspeciesOrName);
  const tierMultiplier = tier === 'elder' ? 1.35 : tier === 'adult' ? 1.15 : tier === 'sub-adult' ? 0.9 : tier === 'juvenile' ? 0.45 : 0.25;
  return defaults.baseDamage * tierMultiplier;
}

// Convert PaleoData for Dino object assignment
export function createPaleoDataObject(subspeciesOrName?: string): PaleoData {
  const entry = findPaleoEntry(subspeciesOrName);
  const m = entry.metrics;
  return {
    threatLevel: entry.metadata.threatLevel,
    threatScore: entry.metadata.threatScore,
    diet: entry.metadata.diet,
    packBehavior: entry.metadata.packBehavior,
    integument: entry.metadata.integument,
    flight: entry.metadata.flight,
    osteologicalCompleteness: entry.metadata.osteologicalCompleteness,
    massKg: m?.massKg,
    lengthMeters: m?.lengthMeters,
    heightMeters: m?.heightMeters,
    topSpeedKmh: m?.topSpeedKmh,
    biteForceNewtons: m?.biteForceNewtons,
    baseDamage: m?.baseDamage,
    baseHealth: m?.baseHealth,
    armorRating: m?.armorRating
  };
}

// ============================================================================
// CRATER MARCH GDD BIOMECHANICAL ARCHETYPES & UNIFIED PALEO SPECS
// ============================================================================
export interface GddBiomechanicalArchetype {
  archetypeTitle: string;
  massKg: number;
  maxSprintMps: number;
  maxNeckYawDeg: number;
  canDualConstraintGrapple: boolean;
  canCarveMudTrenches: boolean;
  weakPointZone: 'limb' | 'organ' | 'tail' | 'structural';
  weakPointName: string;
  weakPointPenaltyDesc: string;
  combatSpecialtyDesc: string;
}

export const GDD_SPECIES_ARCHETYPES: Record<string, GddBiomechanicalArchetype> = {
  Trex: {
    archetypeTitle: 'The Kinetic Bone-Crusher',
    massKg: 7500,
    maxSprintMps: 9.8,
    maxNeckYawDeg: 35,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Lower Jaw (Mandible)',
    weakPointPenaltyDesc: 'Mandibular fracture reduces clamping bite force and grapple lock strength by 50%',
    combatSpecialtyDesc: '57,000 N cortical bone-shattering bite & heavy stampede mud-trench carving (>7 m/s)'
  },
  Tarbosaurus: {
    archetypeTitle: 'The Kinetic Ram',
    massKg: 4500,
    maxSprintMps: 9.8,
    maxNeckYawDeg: 35,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Lower Jaw (Mandible)',
    weakPointPenaltyDesc: 'Lateral shear fracture on mandible disables bone-lock grapple',
    combatSpecialtyDesc: 'Rigid skull kinetic ram & arctometatarsalian straight-line pursuit'
  },
  Ceratosaurus: {
    archetypeTitle: 'The Sub-Apex Striker',
    massKg: 850,
    maxSprintMps: 11.2,
    maxNeckYawDeg: 65,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: false,
    weakPointZone: 'structural',
    weakPointName: 'Forelimb Bones & Dorsal Osteoderms',
    weakPointPenaltyDesc: 'Forelimb fracture breaks dual-constraint claw latch',
    combatSpecialtyDesc: '65° flexible neck yaw & 4-digited forelimb dual-constraint grapple-and-bleed'
  },
  Acrocanthosaurus: {
    archetypeTitle: 'The Apex Grappler',
    massKg: 5500,
    maxSprintMps: 7.5,
    maxNeckYawDeg: 42,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Dorsal Neural Spines & Forelimb Clavicle',
    weakPointPenaltyDesc: 'Neural spine trauma reduces Core Tension Shake shear damage by 55%',
    combatSpecialtyDesc: 'Locked dorsal neural spines & medial humerus rotation for maximum Grab-Shake-Rip flesh tearing'
  },
  Carnotaurus: {
    archetypeTitle: 'The Cursorial Velocity Striker',
    massKg: 1600,
    maxSprintMps: 14.5,
    maxNeckYawDeg: 48,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: false,
    weakPointZone: 'tail',
    weakPointName: 'Caudofemoralis Tail Base',
    weakPointPenaltyDesc: 'Tail base laceration strips sprint acceleration and widens turn radius by 60%',
    combatSpecialtyDesc: 'High-speed linear sprint pursuit & frontal cranial horn ramming'
  },
  Spinosaurus: {
    archetypeTitle: 'The Hydro-Thermal Leviathan',
    massKg: 8000,
    maxSprintMps: 8.8,
    maxNeckYawDeg: 52,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Dorsal Neural Sail',
    weakPointPenaltyDesc: 'Sail fracture causes severe hemorrhage and impairs thermal recovery',
    combatSpecialtyDesc: 'Amphibious scythe-claw raking & conical jaw aquatic pin'
  },
  Triceratops: {
    archetypeTitle: 'The Ceratopsian Phalanx',
    massKg: 9000,
    maxSprintMps: 8.5,
    maxNeckYawDeg: 45,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Parietosquamosal Frill & Syncervical Joint',
    weakPointPenaltyDesc: 'Cracked frill exposes neck vasculature to lethal rear/flank bites',
    combatSpecialtyDesc: 'Ballistic brow-horn impalement (organ puncture) & herd phalanx shield ring'
  },
  Ankylosaurus: {
    archetypeTitle: 'The Thyreophoran Fortress',
    massKg: 6000,
    maxSprintMps: 6.2,
    maxNeckYawDeg: 28,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Keeled Osteoderm Carapace',
    weakPointPenaltyDesc: 'Shattered osteoderm plates reduce armor absorption from 75% to 25%',
    combatSpecialtyDesc: '100,000 N terminal tail-club swing that immediately fractures attacker femur/tibia bones'
  },
  Stegosaurus: {
    archetypeTitle: 'The Caudal Thagomizer Bastion',
    massKg: 4800,
    maxSprintMps: 6.8,
    maxNeckYawDeg: 35,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: true,
    weakPointZone: 'structural',
    weakPointName: 'Vascular Dorsal Plates',
    weakPointPenaltyDesc: 'Damaged vascular plates trigger rapid bleed stacks and stamina loss',
    combatSpecialtyDesc: 'Rear-pivot 4-spike Thagomizer sweep inflicting deep internal organ punctures'
  },
  Pachycephalosaurus: {
    archetypeTitle: 'The Cranial Concussion Rammer',
    massKg: 450,
    maxSprintMps: 10.5,
    maxNeckYawDeg: 65,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: false,
    weakPointZone: 'limb',
    weakPointName: 'Cursorial Tibia / Metatarsals',
    weakPointPenaltyDesc: 'Hindlimb fracture disables cranial charge momentum',
    combatSpecialtyDesc: '25 cm frontoparietal bone-dome charge that fractures ribs and stuns predators'
  },
  Oviraptor: {
    archetypeTitle: 'The Brood Colony Sentinel',
    massKg: 45,
    maxSprintMps: 12.2,
    maxNeckYawDeg: 85,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: false,
    weakPointZone: 'limb',
    weakPointName: 'Hollow Avian Tibiotarsus',
    weakPointPenaltyDesc: 'Leg fracture reduces evasion speed by 70%',
    combatSpecialtyDesc: 'Ultra-agile zig-zag evasion, rhamphotheca beak strikes & rapid clutch brooding'
  },
  Pterodactylus: {
    archetypeTitle: 'The Thermal Spire Skimmer',
    massKg: 25,
    maxSprintMps: 14.0,
    maxNeckYawDeg: 80,
    canDualConstraintGrapple: false,
    canCarveMudTrenches: false,
    weakPointZone: 'structural',
    weakPointName: 'Brachiopatagium Wing Membrane',
    weakPointPenaltyDesc: 'Torn wing membrane grounds flyer and reduces flight speed by 65%',
    combatSpecialtyDesc: 'Quadrupedal vault launch, spire roosting & surface fish skimming'
  },
  Plesiosaurus: {
    archetypeTitle: 'The Pelagic Hydrofoil Hunter',
    massKg: 1200,
    maxSprintMps: 9.5,
    maxNeckYawDeg: 75,
    canDualConstraintGrapple: true,
    canCarveMudTrenches: false,
    weakPointZone: 'tail',
    weakPointName: 'Rear Hydrofoil Flippers',
    weakPointPenaltyDesc: 'Flipper tear halves underwater propulsion and turn rate',
    combatSpecialtyDesc: '40-vertebrae darting neck strike & deep-water prey pinning'
  }
};

export function getGddArchetype(subspeciesOrName?: string): GddBiomechanicalArchetype {
  if (!subspeciesOrName) return GDD_SPECIES_ARCHETYPES.Trex;
  if (GDD_SPECIES_ARCHETYPES[subspeciesOrName]) return GDD_SPECIES_ARCHETYPES[subspeciesOrName];
  const entry = findPaleoEntry(subspeciesOrName);
  const key = entry.metrics?.subspeciesKey || 'Trex';
  return GDD_SPECIES_ARCHETYPES[key] || GDD_SPECIES_ARCHETYPES.Trex;
}

