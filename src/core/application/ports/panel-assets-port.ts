import type { AssetInventoryContract } from '@/core/contracts/assets';

export interface PanelAssetsPort {
  getAssetInventory(sessionId: string): Promise<{ inventory: AssetInventoryContract }>;
}
