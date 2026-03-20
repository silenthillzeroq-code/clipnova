import type { AiConfig, TransformInfo } from './types';

export type AiProviderId = 'openai' | 'gemini' | 'anthropic' | 'ollama';
export type AiCapabilityId =
  | 'clip_processing'
  | 'ai_transforms'
  | 'smart_search'
  | 'semantic_search'
  | 'embeddings'
  | 'ocr'
  | 'compose';

export type AiCapabilityStatus = 'ready' | 'requires_setup' | 'provider_limit' | 'available';

export interface AiProviderProfile {
  id: AiProviderId;
  label: string;
  isLocal: boolean;
  requiresApiKey: boolean;
  supportsEmbeddings: boolean;
  supportsSemanticSearch: boolean;
}

export interface AiCapabilityState {
  id: AiCapabilityId;
  status: AiCapabilityStatus;
  enabled: boolean;
}

export interface AiReadiness {
  provider: AiProviderProfile;
  isConfigured: boolean;
  canValidate: boolean;
  canProcessClips: boolean;
  canUseAiTransforms: boolean;
  canUseSmartSearch: boolean;
  canUseSemanticSearch: boolean;
  canManageEmbeddings: boolean;
  canUseComposeAi: boolean;
  canUseOcr: boolean;
  capabilities: AiCapabilityState[];
}

const AI_PROVIDER_PROFILES: Record<AiProviderId, AiProviderProfile> = {
  openai: {
    id: 'openai',
    label: 'OPENAI',
    isLocal: false,
    requiresApiKey: true,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
  },
  gemini: {
    id: 'gemini',
    label: 'GEMINI',
    isLocal: false,
    requiresApiKey: true,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
  },
  anthropic: {
    id: 'anthropic',
    label: 'ANTHROPIC',
    isLocal: false,
    requiresApiKey: true,
    supportsEmbeddings: false,
    supportsSemanticSearch: false,
  },
  ollama: {
    id: 'ollama',
    label: 'OLLAMA',
    isLocal: true,
    requiresApiKey: false,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
  },
};

export function normalizeAiProvider(provider: string | null | undefined): AiProviderId {
  switch ((provider || '').toLowerCase()) {
    case 'gemini':
      return 'gemini';
    case 'anthropic':
      return 'anthropic';
    case 'ollama':
      return 'ollama';
    case 'openai':
    default:
      return 'openai';
  }
}

export function getAiProviderProfile(provider: string | null | undefined): AiProviderProfile {
  return AI_PROVIDER_PROFILES[normalizeAiProvider(provider)];
}

export function hasAiCredentials(config: Partial<AiConfig> | null | undefined): boolean {
  const profile = getAiProviderProfile(config?.provider);
  if (!profile.requiresApiKey) {
    return true;
  }

  return Boolean(config?.api_key?.trim());
}

export function getAiReadiness(config: Partial<AiConfig> | null | undefined): AiReadiness {
  const provider = getAiProviderProfile(config?.provider);
  const isConfigured = hasAiCredentials(config);
  const canUseSemanticSearch = isConfigured && provider.supportsSemanticSearch;
  const canManageEmbeddings = isConfigured && provider.supportsEmbeddings;

  const capabilities: AiCapabilityState[] = [
    {
      id: 'clip_processing',
      status: isConfigured ? 'ready' : 'requires_setup',
      enabled: isConfigured,
    },
    {
      id: 'ai_transforms',
      status: isConfigured ? 'ready' : 'requires_setup',
      enabled: isConfigured,
    },
    {
      id: 'smart_search',
      status: isConfigured ? 'ready' : 'requires_setup',
      enabled: isConfigured,
    },
    {
      id: 'semantic_search',
      status: provider.supportsSemanticSearch
        ? (isConfigured ? 'ready' : 'requires_setup')
        : 'provider_limit',
      enabled: canUseSemanticSearch,
    },
    {
      id: 'embeddings',
      status: provider.supportsEmbeddings
        ? (isConfigured ? 'ready' : 'requires_setup')
        : 'provider_limit',
      enabled: canManageEmbeddings,
    },
    {
      id: 'ocr',
      status: 'available',
      enabled: true,
    },
    {
      id: 'compose',
      status: isConfigured ? 'ready' : 'requires_setup',
      enabled: isConfigured,
    },
  ];

  return {
    provider,
    isConfigured,
    canValidate: provider.requiresApiKey ? Boolean(config?.api_key?.trim()) : true,
    canProcessClips: isConfigured,
    canUseAiTransforms: isConfigured,
    canUseSmartSearch: isConfigured,
    canUseSemanticSearch,
    canManageEmbeddings,
    canUseComposeAi: isConfigured,
    canUseOcr: true,
    capabilities,
  };
}

export function splitTransforms(transforms: TransformInfo[]): {
  ai: TransformInfo[];
  standard: TransformInfo[];
} {
  const ai: TransformInfo[] = [];
  const standard: TransformInfo[] = [];

  for (const transform of transforms) {
    if (transform.requires_ai) {
      ai.push(transform);
    } else {
      standard.push(transform);
    }
  }

  return { ai, standard };
}
