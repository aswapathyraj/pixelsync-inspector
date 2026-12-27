import { useSyncExternalStore } from 'react';
import type { DesignInventoryState } from '@/core/application/design/design-inventory-service';
import type { AssetInventoryState } from '@/core/application/assets/asset-inventory-service';
import type { TokenState } from '@/core/application/tokens/token-service';
import type { CollectionsState } from '@/core/application/collections/collections-service';
import type { InspectorState } from '@/core/application/inspector/element-inspector-service';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import type { SettingsState } from '@/core/application/settings/settings-store';
import { useAppServices } from '@/shared/services/app-services';

export function useSessionState(): SessionState {
  const { session } = useAppServices();
  return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}

export function useInspectorState(): InspectorState {
  const { inspector } = useAppServices();
  return useSyncExternalStore(inspector.subscribe, inspector.getState, inspector.getState);
}

export function useDesignInventoryState(): DesignInventoryState {
  const { designInventory } = useAppServices();
  return useSyncExternalStore(
    designInventory.subscribe,
    designInventory.getState,
    designInventory.getState,
  );
}

export function useCollectionsState(): CollectionsState {
  const { collections } = useAppServices();
  return useSyncExternalStore(collections.subscribe, collections.getState, collections.getState);
}

export function useSettingsState(): SettingsState {
  const { settings } = useAppServices();
  return useSyncExternalStore(settings.subscribe, settings.getState, settings.getState);
}

export function useAssetInventoryState(): AssetInventoryState {
  const { assetInventory } = useAppServices();
  return useSyncExternalStore(
    assetInventory.subscribe,
    assetInventory.getState,
    assetInventory.getState,
  );
}

export function useTokenState(): TokenState {
  const { tokens } = useAppServices();
  return useSyncExternalStore(tokens.subscribe, tokens.getState, tokens.getState);
}
