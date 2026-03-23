import type {
  AiConfig,
  LocalAiConfig,
  LocalAiMode,
  LocalAiSetupPlan,
  LocalAiStatus,
  SensitiveDataPolicy,
  TransformInfo,
} from './types';

export type AiProviderId = 'openai' | 'gemini' | 'anthropic' | 'ollama';
export type AiCapabilityId =
  | 'clip_processing'
  | 'ai_transforms'
  | 'smart_search'
  | 'semantic_search'
  | 'embeddings'
  | 'ocr'
  | 'compose';
export type AiRouteKind = 'disabled' | 'local' | 'cloud' | 'hybrid';
export type AiCapabilityStatus =
  | 'ready'
  | 'requires_setup'
  | 'provider_limit'
  | 'available'
  | 'blocked_mode'
  | 'blocked_privacy';

export interface AiProviderProfile {
  id: AiProviderId;
  label: string;
  isLocal: boolean;
  requiresApiKey: boolean;
  supportsGeneration: boolean;
  supportsEmbeddings: boolean;
  supportsSemanticSearch: boolean;
  supportsOcr: boolean;
}

export interface AiCapabilityState {
  id: AiCapabilityId;
  status: AiCapabilityStatus;
  enabled: boolean;
  routeKind: AiRouteKind;
}

export interface AiReadinessOptions {
  localConfig?: Partial<LocalAiConfig> | null;
  localStatus?: Partial<LocalAiStatus> | null;
  localSetupPlan?: Partial<LocalAiSetupPlan> | null;
}

export interface AiReadiness {
  provider: AiProviderProfile;
  mode: LocalAiMode;
  routeKind: AiRouteKind;
  isConfigured: boolean;
  canUseAnyAi: boolean;
  cloudConfigured: boolean;
  canValidate: boolean;
  localGenerationAvailable: boolean;
  localEmbeddingAvailable: boolean;
  localOcrAvailable: boolean;
  cloudGenerationAvailable: boolean;
  cloudEmbeddingAvailable: boolean;
  cloudOcrAvailable: boolean;
  canUseSensitiveCloud: boolean;
  sensitivePolicy: SensitiveDataPolicy;
  canProcessClips: boolean;
  canUseAiTransforms: boolean;
  canUseSmartSearch: boolean;
  canUseSemanticSearch: boolean;
  canManageEmbeddings: boolean;
  canUseComposeAi: boolean;
  canUseOcr: boolean;
  capabilities: AiCapabilityState[];
}

export interface AiTaskOptions {
  sensitive?: boolean;
}

interface AiRouteResolution {
  status: AiCapabilityStatus;
  enabled: boolean;
  routeKind: AiRouteKind;
}

const AI_PROVIDER_PROFILES: Record<AiProviderId, AiProviderProfile> = {
  openai: {
    id: 'openai',
    label: 'OPENAI',
    isLocal: false,
    requiresApiKey: true,
    supportsGeneration: true,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
    supportsOcr: false,
  },
  gemini: {
    id: 'gemini',
    label: 'GEMINI',
    isLocal: false,
    requiresApiKey: true,
    supportsGeneration: true,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
    supportsOcr: true,
  },
  anthropic: {
    id: 'anthropic',
    label: 'ANTHROPIC',
    isLocal: false,
    requiresApiKey: true,
    supportsGeneration: true,
    supportsEmbeddings: false,
    supportsSemanticSearch: false,
    supportsOcr: false,
  },
  ollama: {
    id: 'ollama',
    label: 'OLLAMA',
    isLocal: true,
    requiresApiKey: false,
    supportsGeneration: true,
    supportsEmbeddings: true,
    supportsSemanticSearch: true,
    supportsOcr: false,
  },
};

const DEFAULT_LOCAL_MODE: LocalAiMode = 'cloud_only';
const DEFAULT_SENSITIVE_POLICY: SensitiveDataPolicy = 'allow_cloud';

function getEffectiveLocalMode(options?: AiReadinessOptions): LocalAiMode {
  return (
    options?.localStatus?.config?.mode
    ?? options?.localConfig?.mode
    ?? DEFAULT_LOCAL_MODE
  );
}

function getEffectiveSensitivePolicy(
  mode: LocalAiMode,
  options?: AiReadinessOptions,
): SensitiveDataPolicy {
  if (mode === 'local_only') {
    return 'never_send';
  }

  return (
    options?.localStatus?.config?.sensitive_policy
    ?? options?.localConfig?.sensitive_policy
    ?? DEFAULT_SENSITIVE_POLICY
  );
}

function resolveRouteKind(hasLocalRoute: boolean, hasCloudRoute: boolean): AiRouteKind {
  if (hasLocalRoute && hasCloudRoute) {
    return 'hybrid';
  }
  if (hasLocalRoute) {
    return 'local';
  }
  if (hasCloudRoute) {
    return 'cloud';
  }
  return 'disabled';
}

function resolveTaskStatus(
  readiness: AiReadiness,
  task: AiCapabilityId,
  options: AiTaskOptions = {},
): AiRouteResolution {
  const sensitive = Boolean(options.sensitive);
  const localAllowed = readiness.mode === 'local_only' || readiness.mode === 'hybrid';
  const cloudAllowed = readiness.mode === 'cloud_only' || readiness.mode === 'hybrid';

  const localReady = (() => {
    switch (task) {
      case 'semantic_search':
      case 'embeddings':
        return readiness.localEmbeddingAvailable;
      case 'smart_search':
        return readiness.localEmbeddingAvailable || readiness.localGenerationAvailable;
      case 'ocr':
        return readiness.localOcrAvailable;
      default:
        return readiness.localGenerationAvailable;
    }
  })();

  const cloudSupported = (() => {
    switch (task) {
      case 'semantic_search':
        return readiness.provider.supportsSemanticSearch;
      case 'embeddings':
        return readiness.provider.supportsEmbeddings;
      case 'ocr':
        return readiness.provider.supportsOcr;
      case 'smart_search':
        return readiness.provider.supportsSemanticSearch
          || readiness.provider.supportsEmbeddings
          || readiness.provider.supportsGeneration;
      default:
        return readiness.provider.supportsGeneration;
    }
  })();

  const cloudReady = (() => {
    switch (task) {
      case 'semantic_search':
        return readiness.cloudEmbeddingAvailable && readiness.provider.supportsSemanticSearch;
      case 'embeddings':
        return readiness.cloudEmbeddingAvailable && readiness.provider.supportsEmbeddings;
      case 'ocr':
        return readiness.cloudOcrAvailable && readiness.provider.supportsOcr;
      case 'smart_search':
        return readiness.cloudEmbeddingAvailable || readiness.cloudGenerationAvailable;
      default:
        return readiness.cloudGenerationAvailable;
    }
  })();

  if (localReady) {
    return {
      status: 'ready',
      enabled: true,
      routeKind: resolveRouteKind(localReady, cloudReady),
    };
  }

  if (sensitive && cloudReady && !readiness.canUseSensitiveCloud) {
    return {
      status: 'blocked_privacy',
      enabled: false,
      routeKind: cloudAllowed && cloudSupported ? 'cloud' : 'disabled',
    };
  }

  if (cloudReady) {
    return { status: 'ready', enabled: true, routeKind: 'cloud' };
  }

  if (readiness.mode === 'no_ai') {
    return { status: 'blocked_mode', enabled: false, routeKind: 'disabled' };
  }

  if (sensitive && cloudAllowed && !readiness.canUseSensitiveCloud && !localReady) {
    return {
      status: 'blocked_privacy',
      enabled: false,
      routeKind: cloudSupported ? 'cloud' : 'disabled',
    };
  }

  if (localAllowed) {
    return { status: 'requires_setup', enabled: false, routeKind: 'local' };
  }

  if (cloudAllowed) {
    return {
      status: cloudSupported ? 'requires_setup' : 'provider_limit',
      enabled: false,
      routeKind: cloudSupported ? 'cloud' : 'disabled',
    };
  }

  return { status: 'blocked_mode', enabled: false, routeKind: 'disabled' };
}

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

export function getAiReadiness(
  config: Partial<AiConfig> | null | undefined,
  options?: AiReadinessOptions,
): AiReadiness {
  const provider = getAiProviderProfile(config?.provider);
  const mode = getEffectiveLocalMode(options);
  const sensitivePolicy = getEffectiveSensitivePolicy(mode, options);
  const cloudConfigured = hasAiCredentials(config);
  const safeMode = Boolean(options?.localStatus?.config?.safe_mode ?? options?.localConfig?.safe_mode);
  const localModesAllowed = mode === 'local_only' || mode === 'hybrid';
  const cloudModesAllowed = mode === 'cloud_only' || mode === 'hybrid';
  const localRuntimeReady = Boolean(options?.localSetupPlan?.runtime_ready);
  const localGenerationAvailable = localModesAllowed
    && !safeMode
    && localRuntimeReady
    && Boolean(options?.localSetupPlan?.generation_ready);
  const localEmbeddingAvailable = localModesAllowed
    && !safeMode
    && localRuntimeReady
    && Boolean(options?.localSetupPlan?.embedding_ready);
  const localOcrAvailable = mode !== 'no_ai';
  const cloudGenerationAvailable = cloudModesAllowed && cloudConfigured && provider.supportsGeneration;
  const cloudEmbeddingAvailable = cloudModesAllowed && cloudConfigured && provider.supportsEmbeddings;
  const cloudOcrAvailable = cloudModesAllowed && cloudConfigured && provider.supportsOcr;
  const canUseSensitiveCloud = sensitivePolicy === 'allow_cloud';
  const routeKind = resolveRouteKind(
    localGenerationAvailable || localEmbeddingAvailable,
    cloudGenerationAvailable || cloudEmbeddingAvailable,
  );

  const readiness: AiReadiness = {
    provider,
    mode,
    routeKind,
    isConfigured: false,
    canUseAnyAi: false,
    cloudConfigured,
    canValidate: provider.requiresApiKey ? Boolean(config?.api_key?.trim()) : true,
    localGenerationAvailable,
    localEmbeddingAvailable,
    localOcrAvailable,
    cloudGenerationAvailable,
    cloudEmbeddingAvailable,
    cloudOcrAvailable,
    canUseSensitiveCloud,
    sensitivePolicy,
    canProcessClips: false,
    canUseAiTransforms: false,
    canUseSmartSearch: false,
    canUseSemanticSearch: false,
    canManageEmbeddings: false,
    canUseComposeAi: false,
    canUseOcr: mode !== 'no_ai',
    capabilities: [],
  };

  const clipProcessing = resolveTaskStatus(readiness, 'clip_processing');
  const transforms = resolveTaskStatus(readiness, 'ai_transforms');
  const smartSearch = resolveTaskStatus(readiness, 'smart_search');
  const semanticSearch = resolveTaskStatus(readiness, 'semantic_search');
  const embeddings = resolveTaskStatus(readiness, 'embeddings');
  const ocr = resolveTaskStatus(readiness, 'ocr');
  const compose = resolveTaskStatus(readiness, 'compose');

  readiness.canProcessClips = clipProcessing.enabled;
  readiness.canUseAiTransforms = transforms.enabled;
  readiness.canUseSmartSearch = smartSearch.enabled;
  readiness.canUseSemanticSearch = semanticSearch.enabled;
  readiness.canManageEmbeddings = embeddings.enabled;
  readiness.canUseComposeAi = compose.enabled;
  readiness.canUseOcr = ocr.enabled;
  readiness.canUseAnyAi = clipProcessing.enabled
    || transforms.enabled
    || smartSearch.enabled
    || semanticSearch.enabled
    || embeddings.enabled
    || compose.enabled;
  readiness.isConfigured = readiness.canUseAnyAi;
  readiness.capabilities = [
    {
      id: 'clip_processing',
      status: clipProcessing.status,
      enabled: clipProcessing.enabled,
      routeKind: clipProcessing.routeKind,
    },
    {
      id: 'ai_transforms',
      status: transforms.status,
      enabled: transforms.enabled,
      routeKind: transforms.routeKind,
    },
    {
      id: 'smart_search',
      status: smartSearch.status,
      enabled: smartSearch.enabled,
      routeKind: smartSearch.routeKind,
    },
    {
      id: 'semantic_search',
      status: semanticSearch.status,
      enabled: semanticSearch.enabled,
      routeKind: semanticSearch.routeKind,
    },
    {
      id: 'embeddings',
      status: embeddings.status,
      enabled: embeddings.enabled,
      routeKind: embeddings.routeKind,
    },
    {
      id: 'ocr',
      status: ocr.status,
      enabled: ocr.enabled,
      routeKind: ocr.routeKind,
    },
    {
      id: 'compose',
      status: compose.status,
      enabled: compose.enabled,
      routeKind: compose.routeKind,
    },
  ];

  return readiness;
}

export function getAiTaskStatus(
  readiness: AiReadiness,
  task: AiCapabilityId,
  options?: AiTaskOptions,
): AiCapabilityStatus {
  return resolveTaskStatus(readiness, task, options).status;
}

export function canUseAiTask(
  readiness: AiReadiness,
  task: AiCapabilityId,
  options?: AiTaskOptions,
): boolean {
  return resolveTaskStatus(readiness, task, options).enabled;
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
