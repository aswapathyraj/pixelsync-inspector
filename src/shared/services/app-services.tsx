import { createContext, useContext, type ReactNode } from 'react';
import type { DesignInventoryService } from '@/core/application/design/design-inventory-service';
import type { AssetInventoryService } from '@/core/application/assets/asset-inventory-service';
import type { TokenService } from '@/core/application/tokens/token-service';
import type { CollectionsService } from '@/core/application/collections/collections-service';
import type { ElementInspectorService } from '@/core/application/inspector/element-inspector-service';
import type { InspectionSessionService } from '@/core/application/session/inspection-session-service';
import type { SettingsStore } from '@/core/application/settings/settings-store';

export interface AppServices {
  readonly session: InspectionSessionService;
  readonly inspector: ElementInspectorService;
  readonly designInventory: DesignInventoryService;
  readonly assetInventory: AssetInventoryService;
  readonly tokens: TokenService;
  readonly collections: CollectionsService;
  readonly settings: SettingsStore;
}

const AppServicesContext = createContext<AppServices | null>(null);

export function AppServicesProvider({
  services,
  children,
}: {
  services: AppServices;
  children: ReactNode;
}) {
  return <AppServicesContext.Provider value={services}>{children}</AppServicesContext.Provider>;
}

export function useAppServices(): AppServices {
  const services = useContext(AppServicesContext);
  if (services === null) {
    throw new Error('useAppServices must be used inside AppServicesProvider.');
  }
  return services;
}
