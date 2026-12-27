import type {
  ClearSelectionResponseData,
  ConfirmPickerResponseData,
  InspectElementResponseData,
  InspectorSelectionState,
  PickerStateResponseData,
  PickerStepResponseData,
} from '@/core/contracts/inspector';
import type { PickerDirection } from '@/core/domain/elements/element-inspection';

/**
 * Application boundary for element-inspector commands. Implementations own transport;
 * the service owns picker/selection state and stale-session guards.
 */
export interface PanelInspectorPort {
  startPicker(sessionId: string): Promise<PickerStateResponseData>;
  stopPicker(sessionId: string): Promise<PickerStateResponseData>;
  stepPicker(sessionId: string, direction: PickerDirection): Promise<PickerStepResponseData>;
  confirmPicker(sessionId: string): Promise<ConfirmPickerResponseData>;
  inspectElement(sessionId: string, elementId: string): Promise<InspectElementResponseData>;
  clearSelection(sessionId: string): Promise<ClearSelectionResponseData>;
  onInspectorSelection(
    listener: (sessionId: string, payload: InspectorSelectionState) => void,
  ): () => void;
}
