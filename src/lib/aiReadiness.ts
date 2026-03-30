import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useState } from 'react';

import { getAiReadiness, type AiReadiness } from './aiCapabilities';
import type { AiConfig, LocalAiConfig, LocalAiSetupPlan, LocalAiStatus } from './types';

export interface AiReadinessSnapshot {
  aiConfig: AiConfig | null;
  localAiConfig: LocalAiConfig | null;
  localAiStatus: LocalAiStatus | null;
  localAiSetupPlan: LocalAiSetupPlan | null;
  readiness: AiReadiness;
}

interface UseAiReadinessOptions {
  enabled?: boolean;
  detail?: 'basic' | 'full';
}

const EMPTY_AI_CONFIG: AiConfig = {
  provider: 'openai',
  api_key: '',
  model: null,
  base_url: null,
  auto_categorize: false,
  auto_summary: false,
};

function buildAiReadinessSnapshot(
  aiConfig: AiConfig | null,
  localAiConfig: LocalAiConfig | null,
  localAiStatus: LocalAiStatus | null,
  localAiSetupPlan: LocalAiSetupPlan | null,
): AiReadinessSnapshot {
  return {
    aiConfig,
    localAiConfig,
    localAiStatus,
    localAiSetupPlan,
    readiness: getAiReadiness(aiConfig ?? EMPTY_AI_CONFIG, {
      localConfig: localAiStatus?.config ?? localAiConfig ?? null,
      localStatus: localAiStatus,
      localSetupPlan: localAiSetupPlan,
    }),
  };
}

export async function loadAiReadinessSnapshot(
  detail: 'basic' | 'full' = 'basic',
): Promise<AiReadinessSnapshot> {
  let aiConfig: AiConfig | null = null;
  let localAiConfig: LocalAiConfig | null = null;
  let localAiStatus: LocalAiStatus | null = null;
  let localAiSetupPlan: LocalAiSetupPlan | null = null;

  try {
    aiConfig = await invoke<AiConfig>('load_ai_config', {});
  } catch (error) {
    console.error('[aiReadiness] load_ai_config failed:', error);
  }

  try {
    localAiConfig = await invoke<LocalAiConfig>('load_local_ai_config', {});
  } catch (error) {
    console.error('[aiReadiness] load_local_ai_config failed:', error);
  }

  if (detail !== 'full') {
    return buildAiReadinessSnapshot(aiConfig, localAiConfig, null, null);
  }

  try {
    localAiStatus = await invoke<LocalAiStatus>('get_local_ai_status', {});
    if (localAiStatus?.config) {
      localAiConfig = localAiStatus.config;
    }
  } catch (error) {
    console.error('[aiReadiness] get_local_ai_status failed:', error);
  }

  if (localAiStatus) {
    try {
      localAiSetupPlan = await invoke<LocalAiSetupPlan>('get_local_ai_setup_plan', {
        config: localAiStatus.config,
      });
    } catch (error) {
      console.error('[aiReadiness] get_local_ai_setup_plan failed:', error);
    }
  }

  return buildAiReadinessSnapshot(aiConfig, localAiConfig, localAiStatus, localAiSetupPlan);
}

export function notifyAiConfigChanged() {
  window.dispatchEvent(new Event('clipnova:ai-config-changed'));
}

export function useAiReadiness({ enabled = true, detail = 'basic' }: UseAiReadinessOptions = {}) {
  const [snapshot, setSnapshot] = useState<AiReadinessSnapshot>(() =>
    buildAiReadinessSnapshot(null, null, null, null),
  );
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setSnapshot(buildAiReadinessSnapshot(null, null, null, null));
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      setSnapshot(await loadAiReadinessSnapshot(detail));
    } finally {
      setLoading(false);
    }
  }, [detail, enabled]);

  useEffect(() => {
    if (!enabled) {
      setSnapshot(buildAiReadinessSnapshot(null, null, null, null));
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    const refreshGuarded = async () => {
      if (cancelled) {
        return;
      }
      await refresh();
    };

    const subscribe = async () => {
      if (detail !== 'full') {
        return;
      }

      const events = [
        'local-ai-status-refresh',
        'local-ai-model-catalog-refresh',
        'local-ai-runtime-catalog-refresh',
        'local-ai-benchmark-status',
      ] as const;

      for (const eventName of events) {
        unlisteners.push(await listen(eventName, () => { void refreshGuarded(); }));
      }
    };

    void refreshGuarded();
    void subscribe();

    const handleWindowRefresh = () => { void refreshGuarded(); };
    window.addEventListener('clipnova:ai-config-changed', handleWindowRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener('clipnova:ai-config-changed', handleWindowRefresh);
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [detail, enabled, refresh]);

  return {
    ...snapshot,
    loading,
    refresh,
  };
}
