import type { VaultDetectedPasswordPayload } from '../../lib/types';
import { VaultWorkspace } from './VaultWorkspace';

interface VaultViewProps {
  pendingCapture?: VaultDetectedPasswordPayload | null;
  onPendingCaptureHandled?: () => void;
}

export function VaultView({ pendingCapture = null, onPendingCaptureHandled }: VaultViewProps) {
  return (
    <VaultWorkspace
      mode="full"
      pendingCapture={pendingCapture}
      onPendingCaptureHandled={onPendingCaptureHandled}
    />
  );
}
