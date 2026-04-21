import { describe, expect, it } from 'vitest';

import { getAiReadiness, splitTransforms } from '../../lib/aiCapabilities';
import type { AiConfig, TransformInfo, LocalAiSetupPlan } from '../../lib/types';

function makeConfig(overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    provider: 'openai',
    api_key: 'test-key',
    model: null,
    base_url: null,
    auto_categorize: false,
    auto_summary: false,
    ...overrides,
  };
}

describe('aiCapabilities', () => {
  it('treats Ollama as configured without an API key', () => {
    const readiness = getAiReadiness(makeConfig({ provider: 'ollama', api_key: '' }));

    expect(readiness.provider.isLocal).toBe(true);
    expect(readiness.isConfigured).toBe(true);
    expect(readiness.canUseSmartSearch).toBe(true);
    expect(readiness.canManageEmbeddings).toBe(true);
  });

  it('marks Anthropic semantic features as provider-limited', () => {
    const readiness = getAiReadiness(makeConfig({ provider: 'anthropic' }));

    expect(readiness.canUseSemanticSearch).toBe(false);
    expect(readiness.canManageEmbeddings).toBe(false);
    expect(readiness.capabilities.find((item) => item.id === 'semantic_search')?.status).toBe('provider_limit');
    expect(readiness.capabilities.find((item) => item.id === 'embeddings')?.status).toBe('provider_limit');
  });

  it('marks Groq embedding features as provider-limited while keeping generation ready', () => {
    const readiness = getAiReadiness(makeConfig({ provider: 'groq' }));

    expect(readiness.canProcessClips).toBe(true);
    expect(readiness.canUseSemanticSearch).toBe(false);
    expect(readiness.canManageEmbeddings).toBe(false);
    expect(readiness.capabilities.find((item) => item.id === 'clip_processing')?.status).toBe('ready');
    expect(readiness.capabilities.find((item) => item.id === 'semantic_search')?.status).toBe('provider_limit');
  });

  it('requires setup for cloud providers without credentials', () => {
    const readiness = getAiReadiness(makeConfig({ provider: 'gemini', api_key: '' }));

    expect(readiness.isConfigured).toBe(false);
    expect(readiness.canUseSmartSearch).toBe(false);
    expect(readiness.capabilities.find((item) => item.id === 'clip_processing')?.status).toBe('needs_api');
  });

  it('keeps OCR available through local fallback even in cloud-only mode', () => {
    const readiness = getAiReadiness(makeConfig({ provider: 'anthropic', api_key: '' }), {
      localConfig: {
        mode: 'cloud_only',
      },
    });

    expect(readiness.canUseOcr).toBe(true);
    expect(readiness.capabilities.find((item) => item.id === 'ocr')?.status).toBe('ready');
    expect(readiness.capabilities.find((item) => item.id === 'ocr')?.routeKind).toBe('local');
  });

  it('treats semantic search as ready when local embedding setup is complete', () => {
    const setupPlan: Partial<LocalAiSetupPlan> = {
      runtime_ready: true,
      embedding_ready: true,
      generation_ready: false,
    };
    const readiness = getAiReadiness(makeConfig({ provider: 'anthropic', api_key: '' }), {
      localConfig: {
        mode: 'local_only',
        safe_mode: false,
      },
      localSetupPlan: setupPlan,
    });

    expect(readiness.canUseSemanticSearch).toBe(true);
    expect(readiness.capabilities.find((item) => item.id === 'semantic_search')?.status).toBe('ready');
    expect(readiness.capabilities.find((item) => item.id === 'embeddings')?.status).toBe('ready');
    expect(readiness.capabilities.find((item) => item.id === 'semantic_search')?.routeKind).toBe('local');
  });

  it('splits standard and AI transforms', () => {
    const transforms: TransformInfo[] = [
      { id: 'clean_text', name: 'Clean Text', description: 'Normalize whitespace' },
      { id: 'summarize', name: 'Summarize', description: 'Summarize content', requires_ai: true },
    ];

    const result = splitTransforms(transforms);

    expect(result.standard).toHaveLength(1);
    expect(result.standard[0].id).toBe('clean_text');
    expect(result.ai).toHaveLength(1);
    expect(result.ai[0].id).toBe('summarize');
  });
});
