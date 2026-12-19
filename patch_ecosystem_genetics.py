with open('src/lib/ecosystem.ts', 'r') as f:
    text = f.read()

# Add dreamcatcher import
import_stmt = "import { DreamcatcherDNASystem } from './dreamcatcherDNA';"
if import_stmt not in text:
    text = import_stmt + "\n" + text

# Update generate24Traits to generate full 32 traits from DreamcatcherDNASystem
old_generate24 = """export function generate24Traits(baseStats = {}) {
    const r = () => 1.0 + (Math.random() * 0.8 - 0.4);
    const keys = [
      'metabolicEfficiency', 'immuneResponse', 'cellularRegeneration', 'growthHormone', 'thermalTolerance', 'olfactoryReceptor', 'auditoryAcuity', 'visualAcuity',
      'boneDensity', 'muscleMass', 'maxSprintSpeed', 'staminaDecayRate', 'turningAgility', 'packCohesionAffinity', 'threatRecognition', 'vocalRange',
      'strikePower', 'armorDensity', 'jawTensionThreshold', 'territorialAggression', 'painTolerance', 'woundHealing', 'stressResistance', 'longevity',
      'wisdom', 'patience', 'territoryKnowledge', 'leadership', 'scarHardened', 'adaptability', 'environmentalIntuition', 'legacyGenetics'
    ];
    let res = { ...baseStats };
    for (let k of keys) { 
       if (res[k] === undefined) res[k] = r();
    }
    return res;
}"""

new_generate24 = """export function generate24Traits(baseStats = {}) {
    return DreamcatcherDNASystem.generateBaselineGenome(baseStats);
}"""

if old_generate24 in text:
    text = text.replace(old_generate24, new_generate24)
    print("Replaced generate24Traits with DreamcatcherDNASystem.generateBaselineGenome")
else:
    print("Notice: old_generate24 not matched exactly, checking...")

with open('src/lib/ecosystem.ts', 'w') as f:
    f.write(text)

