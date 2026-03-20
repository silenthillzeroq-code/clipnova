import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import './AppDialogs.css';

type DialogInputType = 'text' | 'url' | 'number';

interface BaseDialogOptions {
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  dangerous?: boolean;
}

export interface AlertDialogOptions extends BaseDialogOptions {
  message: string;
}

export interface ConfirmDialogOptions extends BaseDialogOptions {
  message: string;
}

export interface PromptDialogOptions extends BaseDialogOptions {
  defaultValue?: string;
  placeholder?: string;
  inputType?: DialogInputType;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'search' | 'email' | 'tel' | 'url' | 'none';
  allowEmpty?: boolean;
  validate?: (value: string) => boolean;
}

interface AppDialogsContextValue {
  showAlert: (options: AlertDialogOptions) => Promise<void>;
  showConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  showPrompt: (options: PromptDialogOptions) => Promise<string | null>;
}

type AlertRequest = {
  kind: 'alert';
  options: AlertDialogOptions;
  resolve: () => void;
};

type ConfirmRequest = {
  kind: 'confirm';
  options: ConfirmDialogOptions;
  resolve: (value: boolean) => void;
};

type PromptRequest = {
  kind: 'prompt';
  options: PromptDialogOptions;
  resolve: (value: string | null) => void;
};

type DialogRequest = AlertRequest | ConfirmRequest | PromptRequest;

const AppDialogsContext = createContext<AppDialogsContextValue | null>(null);

export function AppDialogsProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const [promptValue, setPromptValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const activeDialog = queue[0] ?? null;

  useEffect(() => {
    if (!activeDialog || activeDialog.kind !== 'prompt') return;
    setPromptValue(activeDialog.options.defaultValue ?? '');
  }, [activeDialog]);

  useEffect(() => {
    if (!activeDialog) return;

    const focusTimer = window.setTimeout(() => {
      if (activeDialog.kind === 'prompt') {
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (activeDialog.kind === 'alert') {
          activeDialog.resolve();
        } else if (activeDialog.kind === 'confirm') {
          activeDialog.resolve(false);
        } else {
          activeDialog.resolve(null);
        }
        setQueue((prev) => prev.slice(1));
        return;
      }

      if (event.key === 'Enter' && activeDialog.kind === 'prompt') {
        const nextValue = promptValue.trim();
        const isValid = activeDialog.options.validate
          ? activeDialog.options.validate(nextValue)
          : activeDialog.options.allowEmpty || nextValue.length > 0;

        if (isValid) {
          event.preventDefault();
          activeDialog.resolve(nextValue);
          setQueue((prev) => prev.slice(1));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeDialog, promptValue]);

  const dismissActiveDialog = useCallback(() => {
    if (!activeDialog) return;
    if (activeDialog.kind === 'alert') {
      activeDialog.resolve();
    } else if (activeDialog.kind === 'confirm') {
      activeDialog.resolve(false);
    } else {
      activeDialog.resolve(null);
    }
    setQueue((prev) => prev.slice(1));
  }, [activeDialog]);

  const resolveActiveDialog = useCallback(() => {
    if (!activeDialog) return;

    if (activeDialog.kind === 'alert') {
      activeDialog.resolve();
    } else if (activeDialog.kind === 'confirm') {
      activeDialog.resolve(true);
    } else {
      activeDialog.resolve(promptValue.trim());
    }

    setQueue((prev) => prev.slice(1));
  }, [activeDialog, promptValue]);

  const promptIsValid = useMemo(() => {
    if (!activeDialog || activeDialog.kind !== 'prompt') return true;
    const nextValue = promptValue.trim();
    if (activeDialog.options.validate) {
      return activeDialog.options.validate(nextValue);
    }
    return activeDialog.options.allowEmpty || nextValue.length > 0;
  }, [activeDialog, promptValue]);

  const contextValue = useMemo<AppDialogsContextValue>(() => ({
    showAlert: (options) =>
      new Promise<void>((resolve) => {
        setQueue((prev) => [...prev, { kind: 'alert', options, resolve }]);
      }),
    showConfirm: (options) =>
      new Promise<boolean>((resolve) => {
        setQueue((prev) => [...prev, { kind: 'confirm', options, resolve }]);
      }),
    showPrompt: (options) =>
      new Promise<string | null>((resolve) => {
        setQueue((prev) => [...prev, { kind: 'prompt', options, resolve }]);
      }),
  }), []);

  const portal = activeDialog && typeof document !== 'undefined'
    ? createPortal(
        <div className="cn-app-dialog">
          <div className="cn-app-dialog__backdrop" onClick={dismissActiveDialog} />
          <div className="cn-app-dialog__panel" onClick={(event) => event.stopPropagation()}>
            {activeDialog.options.title && (
              <div className="cn-app-dialog__header">
                <span className="cn-app-dialog__title">{activeDialog.options.title}</span>
              </div>
            )}

            <div className="cn-app-dialog__body">
              {activeDialog.options.message && (
                <p className="cn-app-dialog__message">{activeDialog.options.message}</p>
              )}

              {activeDialog.kind === 'prompt' && (
                <input
                  ref={inputRef}
                  className="cn-app-dialog__input"
                  type={activeDialog.options.inputType ?? 'text'}
                  inputMode={activeDialog.options.inputMode}
                  value={promptValue}
                  placeholder={activeDialog.options.placeholder}
                  onChange={(event) => setPromptValue(event.target.value)}
                />
              )}
            </div>

            <div className="cn-app-dialog__actions">
              {activeDialog.kind !== 'alert' && (
                <button className="cn-app-dialog__btn" onClick={dismissActiveDialog}>
                  {activeDialog.options.cancelLabel ?? t('actions.cancel', 'CANCEL')}
                </button>
              )}
              <button
                className={`cn-app-dialog__btn${activeDialog.options.dangerous ? ' cn-app-dialog__btn--danger' : ' cn-app-dialog__btn--primary'}`}
                onClick={resolveActiveDialog}
                disabled={activeDialog.kind === 'prompt' && !promptIsValid}
              >
                {activeDialog.options.confirmLabel
                  ?? (activeDialog.kind === 'alert'
                    ? t('actions.ok', 'OK')
                    : activeDialog.kind === 'confirm'
                      ? t('actions.ok', 'OK')
                      : t('actions.apply', 'APPLY'))}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <AppDialogsContext.Provider value={contextValue}>
      {children}
      {portal}
    </AppDialogsContext.Provider>
  );
}

export function useAppDialogs() {
  const context = useContext(AppDialogsContext);
  if (!context) {
    throw new Error('useAppDialogs must be used inside AppDialogsProvider');
  }
  return context;
}
