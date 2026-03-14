import { useState, useCallback } from 'react';
import type { ConfirmVariant } from './ConfirmModal';

interface ConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: ConfirmVariant;
}

/**
 * Hook to show a custom confirmation modal instead of native confirm().
 * 
 * Usage:
 *   const [confirmState, showConfirm] = useConfirm();
 *   
 *   // In handler:
 *   showConfirm({
 *     title: 'Delete?',
 *     message: 'This action cannot be undone.',
 *     variant: 'danger',
 *   }, () => { doSomething(); });
 *   
 *   // In JSX:
 *   <ConfirmModal {...confirmState} />
 */
export function useConfirm() {
    const [state, setState] = useState<{
        open: boolean;
        title: string;
        message: string;
        confirmLabel: string;
        cancelLabel: string;
        variant: ConfirmVariant;
        onConfirm: () => void;
        onCancel: () => void;
    }>({
        open: false,
        title: '',
        message: '',
        confirmLabel: 'OK',
        cancelLabel: 'Отмена',
        variant: 'danger',
        onConfirm: () => { },
        onCancel: () => { },
    });

    const close = useCallback(() => {
        setState(prev => ({ ...prev, open: false }));
    }, []);

    const showConfirm = useCallback((options: ConfirmOptions, onConfirmAction: () => void) => {
        setState({
            open: true,
            title: options.title,
            message: options.message,
            confirmLabel: options.confirmLabel || 'OK',
            cancelLabel: options.cancelLabel || 'Отмена',
            variant: options.variant || 'danger',
            onConfirm: () => {
                close();
                onConfirmAction();
            },
            onCancel: close,
        });
    }, [close]);

    return [state, showConfirm] as const;
}
