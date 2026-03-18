// ContextualTip.tsx — Smart contextual tips that appear based on user activity
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { IconClose, IconLight } from './BrutalIcons';
import './ContextualTip.css';

const STORAGE_KEY = 'clipnova_dismissed_tips';

interface Tip {
  id: string;
  condition: () => boolean;
}

const CONTEXTUAL_TIPS: Tip[] = [
  {
    id: 'first_clip',
    condition: () => {
      const count = parseInt(localStorage.getItem('clipnova_clip_count') || '0', 10);
      return count >= 1 && count <= 3;
    },
  },
  {
    id: 'multi_select',
    condition: () => {
      const count = parseInt(localStorage.getItem('clipnova_clip_count') || '0', 10);
      return count >= 10;
    },
  },
  {
    id: 'search_tip',
    condition: () => {
      const count = parseInt(localStorage.getItem('clipnova_clip_count') || '0', 10);
      return count >= 20;
    },
  },
  {
    id: 'theme_tip',
    condition: () => {
      const sessions = parseInt(localStorage.getItem('clipnova_session_count') || '0', 10);
      return sessions >= 3;
    },
  },
  {
    id: 'tools_tip',
    condition: () => {
      const sessions = parseInt(localStorage.getItem('clipnova_session_count') || '0', 10);
      return sessions >= 5;
    },
  },
];

export function ContextualTip() {
  const { t } = useTranslation();
  const [activeTip, setActiveTip] = useState<Tip | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Track session count
  useEffect(() => {
    const key = 'clipnova_session_count';
    const count = parseInt(localStorage.getItem(key) || '0', 10);
    localStorage.setItem(key, String(count + 1));
  }, []);

  // Evaluate tips periodically
  useEffect(() => {
    const evaluate = () => {
      for (const tip of CONTEXTUAL_TIPS) {
        if (!dismissed.has(tip.id) && tip.condition()) {
          setActiveTip(tip);
          return;
        }
      }
      setActiveTip(null);
    };

    evaluate();
    const interval = setInterval(evaluate, 30000); // Re-evaluate every 30s
    return () => clearInterval(interval);
  }, [dismissed]);

  const handleDismiss = useCallback(() => {
    if (!activeTip) return;
    const next = new Set(dismissed);
    next.add(activeTip.id);
    setDismissed(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    setActiveTip(null);
  }, [activeTip, dismissed]);

  if (!activeTip) return null;

  return (
    <div className="cn-ctx-tip">
      <IconLight size={14} className="cn-ctx-tip__icon" />
      <span className="cn-ctx-tip__text">{t(`tips.${activeTip.id}`)}</span>
      <button className="cn-ctx-tip__close" onClick={handleDismiss}>
        <IconClose size={12} />
      </button>
    </div>
  );
}
