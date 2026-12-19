export const SCIENTIFIC_NAMES: Record<string, string> = {
    'Ankylosaurus': 'Ankylosaurus magniventris',
    'Carnotaurus': 'Carnotaurus sastrei',
    'Oviraptor': 'Oviraptor philoceratops',
    'Pachycephalosaurus': 'Pachycephalosaurus wyomingensis',
    'Plesiosaurus': 'Plesiosaurus dolichodeirus',
    'Pterodactylus': 'Pterodactylus antiquus',
    'Spinosaurus': 'Spinosaurus aegyptiacus',
    'Stegosaurus': 'Stegosaurus stenops',
    'Trex': 'Tyrannosaurus rex',
    'Tyrannosaurus': 'Tyrannosaurus rex',
    'Triceratops': 'Triceratops horridus',
    'Ceratosaurus': 'Ceratosaurus nasicornis',
    'Tarbosaurus': 'Tarbosaurus bataar',
    'Acrocanthosaurus': 'Acrocanthosaurus atokensis',
    'Parasaurolophus': 'Parasaurolophus walkeri'
};

export const VALID_SUBSPECIES = [
    'Ankylosaurus', 'Carnotaurus', 'Oviraptor', 'Pachycephalosaurus',
    'Plesiosaurus', 'Pterodactylus', 'Spinosaurus', 'Stegosaurus',
    'Trex', 'Triceratops'
] as const;

export type ValidSubspecies = typeof VALID_SUBSPECIES[number];

export const HAS_MATCHING_3D_MODEL_SUBSPECIES = new Set<string>(VALID_SUBSPECIES);

export const hasMatching3DModel = (sub?: string): boolean => {
    if (!sub) return false;
    return HAS_MATCHING_3D_MODEL_SUBSPECIES.has(sub);
};

export const normalizeSubspecies = (sub?: string, species?: string): ValidSubspecies => {
    if (sub && (VALID_SUBSPECIES as readonly string[]).includes(sub)) {
        return sub as ValidSubspecies;
    }
    if (sub) {
        const lower = sub.toLowerCase();
        if (lower.includes('stego') || lower.includes('brachio')) return 'Stegosaurus';
        if (lower.includes('tri') || lower.includes('ceratops') || lower.includes('horn') || lower.includes('para')) return 'Triceratops';
        if (lower.includes('ankylo') || lower.includes('armor')) return 'Ankylosaurus';
        if (lower.includes('pachy')) return 'Pachycephalosaurus';
        if (lower.includes('spino')) return 'Spinosaurus';
        if (lower.includes('carno') || lower.includes('cerato')) return 'Carnotaurus';
        if (lower.includes('raptor') || lower.includes('ovi') || lower.includes('deino') || lower.includes('dilo')) return 'Oviraptor';
        if (lower.includes('plesio')) return 'Plesiosaurus';
        if (lower.includes('ptero') || lower.includes('ptera')) return 'Pterodactylus';
        if (lower.includes('rex') || lower.includes('tarbo') || lower.includes('acro') || lower.includes('allo')) return 'Trex';
    }
    if (species === 'piscivore') return 'Pterodactylus';
    return species === 'carnivore' ? 'Trex' : 'Triceratops';
};

export const getScientificName = (subspecies?: string, species?: string, name?: string) => {
    let sub = normalizeSubspecies(subspecies, species);
    if ((!subspecies || sub === 'Trex') && name) {
        const nameSub = normalizeSubspecies(name, species);
        if (nameSub) sub = nameSub;
    }
    return SCIENTIFIC_NAMES[sub] || (subspecies ? SCIENTIFIC_NAMES[subspecies] : undefined) || (species === 'carnivore' ? 'Tyrannosaurus rex' : species === 'piscivore' ? 'Pterodactylus antiquus' : 'Triceratops horridus');
};

const SPECIES_SUFFIX_REGEX =
    /(?:\s*'s)?\s+(?:Trex|Tyrannosaurus(?:\s+rex)?|Allosaurus|Ceratosaurus|Carnotaurus|Deinonychus|Velociraptor|Troodon|Oviraptor|Gallimimus|Therizinosaurus|Dilophosaurus|Spinosaurus|Tarbosaurus|Acrocanthosaurus|Triceratops|Styracosaurus|Stegosaurus|Ankylosaurus|Brachiosaurus|Apatosaurus|Diplodocus|Parasaurolophus|Corythosaurus|Iguanodon|Pachycephalosaurus|Pterodactylus|Pteranodon|Quetzalcoatlus|Dimorphodon|Plesiosaurus|carnivore|herbivore|piscivore)$/i;

export const cleanDinoName = (rawName?: string) => {
    if (!rawName) return 'Scanning...';
    let cleaned = rawName
        .replace(/\bmatriarch\b/gi, '')
        .replace(/\bherd leader\b/gi, '')
        .replace(/\bdefender\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    if (cleaned.startsWith('@')) {
        cleaned = cleaned.replace(SPECIES_SUFFIX_REGEX, '').trim();
    }
    return cleaned || 'Specimen';
};


