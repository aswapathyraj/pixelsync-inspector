import type { DesignInventoryContract } from '@/core/contracts/design';

export interface PanelDesignPort {
  getDesignInventory(sessionId: string): Promise<{ inventory: DesignInventoryContract }>;
}
