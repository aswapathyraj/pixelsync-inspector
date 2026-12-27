import { DesignInventoryService } from '@/core/application/design/design-inventory-service';
import { AssetInventoryService } from '@/core/application/assets/asset-inventory-service';
import { TokenService } from '@/core/application/tokens/token-service';
import { CollectionsService } from '@/core/application/collections/collections-service';
import { ChromeCollectionsRepository } from '@/infrastructure/storage/chrome-collections-repository';
import { ElementInspectorService } from '@/core/application/inspector/element-inspector-service';
import { InspectionSessionService } from '@/core/application/session/inspection-session-service';
import { SettingsStore } from '@/core/application/settings/settings-store';
import { ChromePanelSessionClient } from '@/infrastructure/messaging/panel-session-client';
import { ChromeSettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';
import { ChromeSettingsRepository } from '@/infrastructure/storage/chrome-settings-repository';
import type { AppServices } from '@/shared/services/app-services';

/** Composition root for the side panel: wires Chrome adapters into application services. */
export function createAppServices(): AppServices {
  const client = new ChromePanelSessionClient();
  const session = new InspectionSessionService(client);
  const inspector = new ElementInspectorService(client);
  const designInventory = new DesignInventoryService(client);
  const assetInventory = new AssetInventoryService(client);
  const tokens = new TokenService();
  const collections = new CollectionsService(
    new ChromeCollectionsRepository(new ChromeSettingsKeyValueStore(chrome.storage.local)),
  );
  const settingsRepository = new ChromeSettingsRepository(
    new ChromeSettingsKeyValueStore(chrome.storage.local),
  );
  const settings = new SettingsStore(settingsRepository);
  return { session, inspector, designInventory, assetInventory, tokens, collections, settings };
}
