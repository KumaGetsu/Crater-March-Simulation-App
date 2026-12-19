with open('src/App.tsx', 'r') as f:
    text = f.read()

target = """                    {/* Tab 2: DNA Traits */}
                    <div className={`transition-opacity duration-300 absolute inset-2 flex flex-col justify-center ${activeCardTab === 2 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'}`}>
                        <span className="text-[10px] text-amber-400 font-bold uppercase mb-1 flex items-center gap-1"><Dna size={12} /> Active Mutations & DNA Traits</span>
                        <div 
                          className="flex flex-wrap gap-1.5 overflow-y-auto max-h-[44px] overscroll-contain touch-pan-y" 
                          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
                          data-scrollable="true" 
                          onWheel={(e) => e.stopPropagation()}
                        >
                            {((focusedDinoData as any).traits || []).length === 0 ? (
                                <span className="text-xs text-slate-500 italic">No special mutations present.</span>
                            ) : (
                                ((focusedDinoData as any).traits || []).map((trait: string) => (
                                    <span key={trait} className="text-[10px] text-indigo-300 font-bold uppercase bg-indigo-500/20 px-2 py-0.5 rounded border border-indigo-500/30">
                                        {trait}
                                    </span>
                                ))
                            )}
                        </div>
                    </div>"""

replacement = """                    {/* Tab 2: DNA Traits & Dreamcatcher Summary */}
                    <div className={`transition-opacity duration-300 absolute inset-2 flex flex-col justify-between ${activeCardTab === 2 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'}`}>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-amber-400 font-bold uppercase flex items-center gap-1">
                            <Dna size={12} /> Dreamcatcher DNA & Traits
                          </span>
                          <button
                            onClick={() => setShowDreamcatcherModal(true)}
                            className="text-[8.5px] font-bold text-cyan-300 hover:text-white bg-cyan-500/20 hover:bg-cyan-500/30 px-1.5 py-0.5 rounded border border-cyan-500/40 transition-colors flex items-center gap-1"
                          >
                            Full 32 Loci Inspector →
                          </button>
                        </div>
                        <div 
                          className="flex flex-wrap gap-1 overflow-y-auto max-h-[40px] overscroll-contain touch-pan-y" 
                          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
                          data-scrollable="true" 
                          onWheel={(e) => e.stopPropagation()}
                        >
                            {((focusedDinoData as any).traits || []).map((trait: string) => (
                                <span key={trait} className="text-[9px] text-indigo-300 font-bold uppercase bg-indigo-500/20 px-1.5 py-0.5 rounded border border-indigo-500/30">
                                    {trait}
                                </span>
                            ))}
                            <span className="text-[9px] text-emerald-300 font-mono bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30">
                              Bitmask: {DreamcatcherDNASystem.serializeToBitmask(focusedDinoData)}
                            </span>
                        </div>
                    </div>"""

if target in text:
    text = text.replace(target, replacement)
    print("Replaced Tab 2 with enhanced Dreamcatcher DNA info")
else:
    print("Tab 2 target not matched")

with open('src/App.tsx', 'w') as f:
    f.write(text)

