with open('src/lib/designDocContent.ts', 'r') as f:
    text = f.read()

# Verify if Dreamcatcher DNA section is present and update it with the full detailed specifications
sec2_content = """### 2. Dreamcatcher DNA System (Updated Implementation)
The genetic architecture utilizes the Dreamcatcher DNA System, representing an individual’s ontological progression through concentric rings and trait loci:

```
                  [ Elder Ring: 8 Nodes ]
              [ Adult Ring: 8 Nodes ]
          [ Sub-Adult Ring: 8 Nodes ]
      [ Juvenile Ring: 8 Nodes ]
  ( Inner Circle: Egg / Hatchling Phase )
```

* **Loci Topology:**
  * **Core Circle:** Egg / Hatchling Phase (Zero modifier slots; unmutated baseline potential).
  * **Ring 1 (Juvenile):** 8 Trait Nodes unlocked (Metabolic Efficiency, Immune Response, Cellular Regeneration, Growth Hormone, Thermal Tolerance, Olfactory Acuity, Auditory Acuity, Visual Acuity).
  * **Ring 2 (Sub-Adult):** 8 Trait Nodes unlocked (Bone Density, Muscle Mass, Sprint Velocity, Stamina Decay, Turning Agility, Pack Cohesion, Threat Recognition, Vocal Range).
  * **Ring 3 (Adult):** 8 Trait Nodes unlocked (Strike Power, Armor Density, Jaw Tension, Territorial Aggression, Pain Tolerance, Wound Healing, Stress Resistance, Longevity).
  * **Ring 4 (Elder):** 8 Trait Nodes unlocked (Wisdom, Ambush Patience, Territory Knowledge, Matriarchal Leadership, Scar Hardened, Phenotypic Plasticity, Environmental Intuition, Legacy Genetics).
  * **Total Capacity:** 32 mutable and heritable trait loci per fully developed specimen.

* **Fog-of-Genetics (Visualization):**
  * Hatchling/Egg phase highlights the inner circle with outer rings grayed out/masked.
  * Growth thresholds dynamically resolve outer rings, illuminating nodes in color-coded tiers based on quality/potency (Common, Uncommon, Rare, Apex, Legendary).

* **Matriarch Knowledge Repository & Crossover:**
  * Only Matriarchs hold reproductive viability.
  * Offspring cannot reproduce; their imperative is pack survival, territory preservation, and Matriarch defense.
  * Successful lived experiences (e.g., surviving encounters, hazards, or reaching maturity) feed behavioral weights and traits back into the Matriarch’s genetic memory pool.
  * **Subspecies Skewing (Weighted Stochastic Crossover):** If multiple offspring diverge into a specific phenotypic adaptation path (e.g., five offspring develop heavy cold-insulation traits versus one developing speed), the Matriarch’s subsequent clutch samples from this weighted distribution, shifting the species' evolutionary trajectory toward that dominant path.

* **Epigenetic Drift & Phenotypic Adaptation:**
  * Real-time events trigger somatic DNA alterations.
  * Surviving extreme environmental crises (e.g., escaping a forest fire, enduring an Alberta blizzard) shifts behavioral neural weights (fire/heat threat awareness, pathing aversion) and writes latent environmental tolerance tags into the lineage.
"""

# If text contains "### 9.1 Dreamcatcher DNA Visualizer", append or update
if "### 9.1 Dreamcatcher DNA Visualizer" in text:
    text = text.replace("### 9.1 Dreamcatcher DNA Visualizer", sec2_content + "\n### 9.1 Dreamcatcher DNA Visualizer")
    print("Updated designDocContent.ts with Section 2 specifications")

with open('src/lib/designDocContent.ts', 'w') as f:
    f.write(text)

