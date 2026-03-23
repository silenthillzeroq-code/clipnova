import { describe, expect, it } from 'vitest';

import { localAiGuidedProfileOptions } from '../../lib/localAi';

describe('localAi', () => {
  it('returns recommended and weaker fallback when selected profile matches recommendation', () => {
    expect(localAiGuidedProfileOptions('baseline_6gb', 'baseline_6gb')).toEqual([
      'baseline_6gb',
      'd_gpu_4gb',
    ]);
  });

  it('returns recommended and currently selected profile when user picked a different tier', () => {
    expect(localAiGuidedProfileOptions('performance_8gb', 'baseline_6gb')).toEqual([
      'baseline_6gb',
      'performance_8gb',
    ]);
  });

  it('does not invent a weaker fallback when recommendation is already the lightest tier', () => {
    expect(localAiGuidedProfileOptions('cpu_first', 'cpu_first')).toEqual(['cpu_first']);
  });
});
