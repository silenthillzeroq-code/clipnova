// aiSessionStats.ts — Per-session AI action counters (spec §13.2)
import { create } from 'zustand';
import type { AiRouteKind } from '../lib/aiCapabilities';

interface AiSessionStats {
    /** Number of tasks processed locally */
    localTasks: number;
    /** Number of tasks sent to cloud */
    cloudTasks: number;
    /** Number of sensitive tasks (all routed locally) */
    sensitiveTasks: number;

    /** Record a completed AI action */
    recordAction: (routeKind: AiRouteKind, sensitive: boolean) => void;
    /** Reset all counters (e.g. on manual reset) */
    reset: () => void;
}

export const useAiSessionStats = create<AiSessionStats>((set) => ({
    localTasks: 0,
    cloudTasks: 0,
    sensitiveTasks: 0,

    recordAction: (routeKind, sensitive) =>
        set((state) => ({
            localTasks: state.localTasks + (routeKind === 'local' || routeKind === 'hybrid' ? 1 : 0),
            cloudTasks: state.cloudTasks + (routeKind === 'cloud' ? 1 : 0),
            sensitiveTasks: state.sensitiveTasks + (sensitive ? 1 : 0),
        })),

    reset: () => set({ localTasks: 0, cloudTasks: 0, sensitiveTasks: 0 }),
}));
