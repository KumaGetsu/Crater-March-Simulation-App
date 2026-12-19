with open('src/lib/ecosystem.ts', 'r') as f:
    text = f.read()

# 1. Ensure import
import_line = "import { DreamcatcherDNASystem } from './dreamcatcherDNA';\n"
if "from './dreamcatcherDNA'" not in text:
    text = import_line + text

# 2. Replace generate24Traits body
start_sig = "export function generate24Traits(baseStats = {}) {"
end_sig = "return res;\n}"

start_pos = text.find(start_sig)
end_pos = text.find(end_sig, start_pos)
if start_pos != -1 and end_pos != -1:
    old_func = text[start_pos : end_pos + len(end_sig)]
    new_func = """export function generate24Traits(baseStats: Record<string, number> = {}) {
    return DreamcatcherDNASystem.generateBaselineGenome(baseStats);
}"""
    text = text[:start_pos] + new_func + text[end_pos + len(end_sig):]
    print("Replaced generate24Traits cleanly")

# 3. Replace carnivore egg laying to sample Matriarch's repository
# Old: ...generate24Traits()
carn_old = """                       state.eggs.push({
                           id: "egg_" + Math.random(),
                           x: laidEggX,
                           y: laidEggY,
                           species: d.species, subspecies: d.subspecies, size: isFlyer ? 0.35 : 0.45,
                           timer: 600 + Math.random() * 200,
                           supporter: getNextEggSupporter(state),
                           packId: d.packId, packHue: d.packHue, packPattern: d.packPattern,
                           ...(() => {
                               const t = generateRandomTraits();
                               return { traits: t, ...getThresholds(t) };
                           })(),
                           ...generate24Traits()
                       });"""

carn_new = """                       const clutchGenome = DreamcatcherDNASystem.sampleClutchGenome(d, (d as any).matriarchMemoryPool);
                       state.eggs.push({
                           id: "egg_" + Math.random(),
                           x: laidEggX,
                           y: laidEggY,
                           species: d.species, subspecies: d.subspecies, size: isFlyer ? 0.35 : 0.45,
                           timer: 600 + Math.random() * 200,
                           supporter: getNextEggSupporter(state),
                           packId: d.packId, packHue: d.packHue, packPattern: d.packPattern,
                           ...(() => {
                               const t = generateRandomTraits();
                               return { traits: t, ...getThresholds(t) };
                           })(),
                           ...clutchGenome
                       });"""

if carn_old in text:
    text = text.replace(carn_old, carn_new)
    print("Upgraded carnivore clutch reproduction with Weighted Stochastic Crossover")
else:
    print("Carnivore clutch exact string not found, will search dynamically")

# 4. Replace herbivore egg laying
herb_old = """                    for (let e = 0; e < numEggs; e++) {
                       state.eggs.push({
                           id: "egg_" + Math.random(),
                           x: d.homeNest.x + (Math.random() - 0.5), y: d.homeNest.y + (Math.random() - 0.5),
                           species: d.species, subspecies: d.subspecies, size: 0.3,
                           timer: 600 + Math.random() * 200,
                           supporter: getNextEggSupporter(state),
                           packId: d.packId, packHue: d.packHue, packPattern: d.packPattern,
                           ...(() => {
                               const t = generateRandomTraits();
                               return { traits: t, ...getThresholds(t) };
                           })(),
                           ...generate24Traits()
                       });
                    }"""

herb_new = """                    const clutchGenome = DreamcatcherDNASystem.sampleClutchGenome(d, (d as any).matriarchMemoryPool);
                    for (let e = 0; e < numEggs; e++) {
                       state.eggs.push({
                           id: "egg_" + Math.random(),
                           x: d.homeNest.x + (Math.random() - 0.5), y: d.homeNest.y + (Math.random() - 0.5),
                           species: d.species, subspecies: d.subspecies, size: 0.3,
                           timer: 600 + Math.random() * 200,
                           supporter: getNextEggSupporter(state),
                           packId: d.packId, packHue: d.packHue, packPattern: d.packPattern,
                           ...(() => {
                               const t = generateRandomTraits();
                               return { traits: t, ...getThresholds(t) };
                           })(),
                           ...clutchGenome
                       });
                    }"""

if herb_old in text:
    text = text.replace(herb_old, herb_new)
    print("Upgraded herbivore clutch reproduction with Weighted Stochastic Crossover")
else:
    print("Herbivore clutch exact string not found, will search dynamically")

with open('src/lib/ecosystem.ts', 'w') as f:
    f.write(text)

