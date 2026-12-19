import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { EcosystemEvent } from './EventSlideshow';
import { AlertTriangle } from 'lucide-react';

interface MajorEventOverlayProps {
    event: EcosystemEvent | null;
    onComplete: () => void;
}

export function MajorEventOverlay({ event, onComplete }: MajorEventOverlayProps) {
    const onCompleteRef = React.useRef(onComplete);
    onCompleteRef.current = onComplete;

    useEffect(() => {
        if (event) {
            const timer = setTimeout(() => {
                onCompleteRef.current();
            }, 6000);
            return () => clearTimeout(timer);
        }
    }, [event]);

    return (
        <AnimatePresence>
            {event && (
                <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-[300] pointer-events-none flex items-center justify-center bg-black/60 backdrop-blur-sm"
                >
                    <motion.div
                        initial={{ scale: 0.5, y: 50 }}
                        animate={{ scale: 1, y: 0 }}
                        exit={{ scale: 0.8, opacity: 0 }}
                        transition={{ type: "spring", bounce: 0.5 }}
                        className="flex flex-col items-center text-center max-w-lg p-8"
                    >
                        <motion.div 
                            animate={{ rotate: [0, -10, 10, -10, 0] }}
                            transition={{ repeat: Infinity, duration: 2 }}
                            className="text-red-500 mb-4"
                        >
                            <AlertTriangle size={64} />
                        </motion.div>
                        
                        <h1 className="text-4xl font-black text-white uppercase tracking-widest drop-shadow-2xl mb-2">
                            {event.eventData?.type === 'meteor' ? 'METEOR SHOWER' : 'MAJOR EVENT'}
                        </h1>
                        <p className="text-xl text-red-200 font-medium">
                            {event.msg}
                        </p>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
