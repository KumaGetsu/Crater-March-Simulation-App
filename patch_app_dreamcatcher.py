with open('src/App.tsx', 'r') as f:
    text = f.read()

# 1. Imports
if "import { DreamcatcherInspectorModal } from './components/DreamcatcherInspectorModal';" not in text:
    old_imp = "import { DreamcatcherDNA } from './components/DreamcatcherDNA';"
    new_imp = """import { DreamcatcherDNA } from './components/DreamcatcherDNA';
import { DreamcatcherInspectorModal } from './components/DreamcatcherInspectorModal';
import { DreamcatcherDNASystem } from './lib/dreamcatcherDNA';"""
    text = text.replace(old_imp, new_imp)
    print("Added DreamcatcherInspectorModal import to App.tsx")

# 2. Add state for showDreamcatcherModal
if "const [showDreamcatcherModal, setShowDreamcatcherModal] = useState(false);" not in text:
    target_state = "const [showTraitsPopover, setShowTraitsPopover] = useState(false);"
    new_state = """const [showTraitsPopover, setShowTraitsPopover] = useState(false);
  const [showDreamcatcherModal, setShowDreamcatcherModal] = useState(false);"""
    text = text.replace(target_state, new_state)
    print("Added showDreamcatcherModal state to App.tsx")

# 3. In Dino Header Stamp render, make click open either Inspector or Popover, with quick inspect badge
old_stamp = """                    {/* Dreamcatcher DNA Stamp */}
                    <div className="relative shrink-0">
                      <DreamcatcherRarityStamp 
                          growthStage={
                            (focusedDinoData.role === 'incubating' || focusedDinoData.tier === 'hatchling' || (focusedDinoData.overallProgress || 0) < 10) 
                              ? 'egg' 
                              : (focusedDinoData.overallProgress || 0) < 33 
                                ? 'juvenile' 
                                : (focusedDinoData.overallProgress || 0) < 66 
                                  ? 'subadult' 
                                  : (focusedDinoData.overallProgress || 0) < 90 
                                    ? 'adult' 
                                    : 'elder'
                          } 
                          dna={focusedDinoData as DinoDNA}
                          size={72}
                          onClick={() => setShowTraitsPopover(!showTraitsPopover)}
                      />
                    </div>"""

new_stamp = """                    {/* Dreamcatcher DNA Stamp */}
                    <div className="relative shrink-0 flex flex-col items-center">
                      <DreamcatcherDNA 
                          growthProgress={focusedDinoData.overallProgress || focusedDinoData.growthProgress || 0}
                          tier={focusedDinoData.tier}
                          isEgg={focusedDinoData.role === 'incubating' || focusedDinoData.tier === 'hatchling' || (focusedDinoData.overallProgress || 0) < 10}
                          dnaStats={focusedDinoData as any}
                          size={72}
                          className="cursor-pointer hover:scale-105 transition-transform"
                          onClick={() => setShowDreamcatcherModal(true)}
                      />
                      <button 
                        onClick={() => setShowDreamcatcherModal(true)}
                        className="mt-1 text-[8px] font-bold uppercase tracking-wider text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 transition-colors flex items-center gap-0.5"
                        title="Open 32-Node Dreamcatcher DNA Inspector"
                      >
                        <Dna size={9} /> DNA 32
                      </button>
                    </div>"""

if old_stamp in text:
    text = text.replace(old_stamp, new_stamp)
    print("Updated Dreamcatcher DNA stamp in specimen header")
else:
    print("Notice: old_stamp not matched exactly")

# 4. Render DreamcatcherInspectorModal at bottom of App.tsx
target_bottom_modal = "{/* Design Document Modal */}"
modal_render = """{/* Dreamcatcher DNA 32-Node Inspector Modal */}
      {showDreamcatcherModal && focusedDinoData && (
        <DreamcatcherInspectorModal
          dino={focusedDinoData as any}
          onClose={() => setShowDreamcatcherModal(false)}
        />
      )}

      {/* Design Document Modal */}"""

if "{showDreamcatcherModal &&" not in text and target_bottom_modal in text:
    text = text.replace(target_bottom_modal, modal_render)
    print("Added DreamcatcherInspectorModal render to App.tsx")

with open('src/App.tsx', 'w') as f:
    f.write(text)

