import { useMemo } from 'react';

import {
    getFeatureStatus,
    type AiCapabilityId,
    type AiReadiness,
    type AiRouteKind,
    type AiTaskOptions,
    type FeatureStatus,
} from './aiCapabilities';

export interface AiCapabilityResult {
    available: boolean;
    status: FeatureStatus;
    routeKind: AiRouteKind;
}

/**
 * Resolve a specific AI capability to its availability and feature status.
 *
 * Usage:
 * ```tsx
 * const { available, status } = useAiCapability(aiReadiness, 'ai_transforms');
 * if (available) showAiButton({ badge: status.badge });
 * ```
 */
export function useAiCapability(
    readiness: AiReadiness,
    capabilityId: AiCapabilityId,
    options?: AiTaskOptions,
): AiCapabilityResult {
    return useMemo(() => {
        const featureStatus = getFeatureStatus(readiness, capabilityId, options);
        const cap = readiness.capabilities.find((c) => c.id === capabilityId);
        return {
            available: featureStatus.available,
            status: featureStatus,
            routeKind: cap?.routeKind ?? 'disabled',
        };
    }, [readiness, capabilityId, options]);
}
