with open('src/lib/ecosystem.ts', 'r') as f:
    text = f.read()

# 1. When a dinosaur matures to a new tier, also record pack experience back to the Matriarch!
tier_hook_old = """    if (oldTier && oldTier !== d.tier) {
        const milestone = MutationSystem.recordTierGrowth(d, d.tier);
        if (milestone) {
            callbacks.addLog(`🧬 EVOLUTION: ${d.name} matured to ${d.tier}! Acquired: ${milestone.title}`, 'success');
        }
    }"""

tier_hook_new = """    if (oldTier && oldTier !== d.tier) {
        const milestone = MutationSystem.recordTierGrowth(d, d.tier);
        if (milestone) {
            callbacks.addLog(`🧬 EVOLUTION: ${d.name} matured to ${d.tier}! Acquired: ${milestone.title}`, 'success');
        }
        // Matriarch Knowledge Repository: Feed maturity experience back to pack Matriarch
        if (!d.isMatriarch && d.packId) {
            const packMatriarch = state.dinos.find(m => m.packId === d.packId && m.isMatriarch && m.health > 0);
            if (packMatriarch) {
                if (!packMatriarch.matriarchMemoryPool) {
                    packMatriarch.matriarchMemoryPool = DreamcatcherDNASystem.initializeMatriarchPool(packMatriarch);
                }
                DreamcatcherDNASystem.recordPackExperienceToMatriarch(
                    packMatriarch.matriarchMemoryPool as any,
                    {
                        category: 'maturity_milestone',
                        specimen: d,
                        traitAffected: milestone?.geneAffected || 'metabolicEfficiency',
                        boost: 0.05,
                        description: `Offspring ${d.name} attained ${d.tier} phase, reinforcing lineage survival potential.`
                    }
                );
            }
        }
    }"""

if tier_hook_old in text:
    text = text.replace(tier_hook_old, tier_hook_new)
    print("Added Matriarch maturity feedback hook")
else:
    print("tier_hook_old not matched")

# 2. Epigenetic drift during environmental hazards
# In hazard loop, when dinos are within hazard radius or fleeing
hazard_tornado_old = """      if (dist < (h.radius || 4.8)) {
        d.health = Math.max(1, d.health - 0.4);
        d.state = "fleeing";
        const pushAngle = Math.atan2(d.y - h.y, d.x - h.x);
        d.vx = (d.vx || 0) + Math.cos(pushAngle) * 0.12;
        d.vy = (d.vy || 0) + Math.sin(pushAngle) * 0.12;
      }"""

hazard_tornado_new = """      if (dist < (h.radius || 4.8)) {
        d.health = Math.max(1, d.health - 0.4);
        d.state = "fleeing";
        const pushAngle = Math.atan2(d.y - h.y, d.x - h.x);
        d.vx = (d.vx || 0) + Math.cos(pushAngle) * 0.12;
        d.vy = (d.vy || 0) + Math.sin(pushAngle) * 0.12;
        // Epigenetic drift trigger: squall/tornado crisis evasion
        if (Math.random() < 0.03) {
          DreamcatcherDNASystem.triggerEpigeneticHazardDrift(d, 'tornado', 0.8);
        }
      }"""

if hazard_tornado_old in text:
    text = text.replace(hazard_tornado_old, hazard_tornado_new)
    print("Added tornado epigenetic drift hook")
else:
    print("hazard_tornado_old not matched")

# 3. Also when surviving combat or lethal stress, feed back to Matriarch upon specimen survival or succession
# Update ringTraitsBitmask periodically for live dinos
tick_bitmask_snippet = """    // Maintain 32-Node Dreamcatcher Bitmask for telemetry & census
    if (d.age % 120 === 0) {
      d.ringTraitsBitmask = DreamcatcherDNASystem.serializeToBitmask(d);
    }
"""

target_loc = "const speciesScale = (d.subspecies && SPECIES_SIZE_MAP[d.subspecies]) ? SPECIES_SIZE_MAP[d.subspecies] : 1.0;"
if target_loc in text:
    text = text.replace(target_loc, tick_bitmask_snippet + "    " + target_loc)
    print("Added ringTraitsBitmask maintenance")

with open('src/lib/ecosystem.ts', 'w') as f:
    f.write(text)

