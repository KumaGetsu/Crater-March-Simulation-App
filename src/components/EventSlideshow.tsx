import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Navigation } from 'lucide-react';

export interface EcosystemEvent {
    id: string;
    msg: string;
    type: "info" | "warn" | "alert" | "success";
    eventData?: {
        type: string;
        x: number;
        y: number;
        subspecies?: string;
        major?: boolean;
    };
    timestamp: number;
}

interface EventSlideshowProps {
    events: EcosystemEvent[];
    cameraX: number;
    cameraY: number;
}

export function EventSlideshow({ events, cameraX, cameraY }: EventSlideshowProps) {
    const [displayEvents, setDisplayEvents] = useState<EcosystemEvent[]>([]);

    useEffect(() => {
        const now = Date.now();
        // Keep only events from the last 8 seconds, max 4 at a time
        const recent = events
            .filter(e => e.eventData && (now - e.timestamp) < 8000 && !e.eventData.major)
            .slice(typeof window !== "undefined" && window.innerWidth < 768 ? -1 : -3)
            .reverse(); // Newest first
            
        setDisplayEvents(recent);
    }, [events]);

    const getDirectionAndDistance = (ex: number, ey: number) => {
        const dx = ex - cameraX;
        const dy = ey - cameraY;
        const angle = Math.atan2(dy, dx) * (180 / Math.PI);
        const dist = Math.hypot(dx, dy);
        return { angle, dist: Math.round(dist) };
    };

    return (
        <div className="absolute bottom-[280px] left-1/2 -translate-x-1/2 flex gap-4 z-[150] w-full max-w-5xl px-4 justify-center pointer-events-none">
            <AnimatePresence>
                {displayEvents.map((evt) => {
                    const { angle, dist } = getDirectionAndDistance(evt.eventData!.x, evt.eventData!.y);
                    const sub = evt.eventData!.subspecies || 'Trex';
                    const isAlert = evt.type === 'warn' || evt.type === 'alert';
                    
                    return (
                        <motion.div
                            key={evt.id}
                            initial={{ opacity: 0, x: -50, scale: 0.8 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: 50, scale: 0.8 }}
                            transition={{ type: "spring", stiffness: 300, damping: 25 }}
                            className={`pointer-events-auto shrink-0 w-64 bg-slate-900/90 backdrop-blur-xl border ${isAlert ? 'border-red-500/50' : 'border-sky-500/30'} rounded-2xl shadow-2xl overflow-hidden flex flex-col`}
                        >
                            {/* Species Header Container */}
                            <div className="h-14 w-full bg-gradient-to-b from-black/50 to-transparent relative border-b border-white/5 flex items-center px-3">
                                <span className="text-xs font-black uppercase tracking-wider text-white/90">{sub}</span>
                                
                                {/* Direction Pointer */}
                                <div className="absolute top-2 right-2 bg-black/50 backdrop-blur-md rounded-full px-2 py-1 flex items-center gap-1 border border-white/10">
                                    <Navigation 
                                        size={12} 
                                        className={isAlert ? "text-red-400" : "text-sky-400"} 
                                        style={{ transform: `rotate(${angle + 90}deg)` }} 
                                    />
                                    <span className="text-[10px] text-white font-bold">{dist}m</span>
                                </div>
                            </div>
                            
                            {/* Content */}
                            <div className="p-3">
                                <div className="text-[10px] uppercase font-black tracking-widest text-slate-400 mb-1">
                                    {evt.eventData!.type.toUpperCase()}
                                </div>
                                <div className="text-xs text-slate-200 font-medium leading-snug">
                                    {evt.msg}
                                </div>
                            </div>
                            
                            {/* Progress Bar */}
                            <motion.div 
                                initial={{ width: "100%" }}
                                animate={{ width: "0%" }}
                                transition={{ duration: 8, ease: "linear" }}
                                className={`h-1 ${isAlert ? 'bg-red-500' : 'bg-sky-500'}`}
                            />
                        </motion.div>
                    );
                })}
            </AnimatePresence>
        </div>
    );
}
