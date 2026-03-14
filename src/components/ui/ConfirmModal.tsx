import { useEffect, useRef } from 'react';
import { AlertTriangle, Trash2, HelpCircle } from 'lucide-react';
import { t } from '../../i18n';
import './ConfirmModal.css';

export type ConfirmVariant = 'danger' | 'warning' | 'info';

interface ConfirmModalProps {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: ConfirmVariant;
    onConfirm: () => void;
    onCancel: () => void;
}

const icons: Record<ConfirmVariant, React.ReactNode> = {
    danger: <Trash2 size={28} />,
    warning: <AlertTriangle size={28} />,
    info: <HelpCircle size={28} />,
};

export function ConfirmModal({
    open,
    title,
    message,
    confirmLabel = 'OK',
    cancelLabel,
    variant = 'danger',
    onConfirm,
    onCancel,
}: ConfirmModalProps) {
    const confirmRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onCancel();
            if (e.key === 'Enter') onConfirm();
        };
        window.addEventListener('keydown', handleKey);
        // Focus the confirm button
        setTimeout(() => confirmRef.current?.focus(), 50);
        return () => window.removeEventListener('keydown', handleKey);
    }, [open, onCancel, onConfirm]);

    if (!open) return null;

    return (
        <div className="cfm-overlay" onClick={onCancel}>
            <div className={`cfm-modal cfm-modal--${variant}`} onClick={e => e.stopPropagation()}>
                <div className={`cfm-icon cfm-icon--${variant}`}>
                    {icons[variant]}
                </div>
                <h3 className="cfm-title">{title}</h3>
                <p className="cfm-message">{message}</p>
                <div className="cfm-actions">
                    <button className="cfm-btn cfm-btn--cancel" onClick={onCancel}>
                        {cancelLabel || t('actions.cancel')}
                    </button>
                    <button
                        ref={confirmRef}
                        className={`cfm-btn cfm-btn--confirm cfm-btn--${variant}`}
                        onClick={onConfirm}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
