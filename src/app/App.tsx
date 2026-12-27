import { useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_VIEW, VIEW_TITLES, type ViewId } from '@/app/routing/views';
import {
  useAssetInventoryState,
  useCollectionsState,
  useDesignInventoryState,
  useInspectorState,
  useSessionState,
  useSettingsState,
  useTokenState,
} from '@/app/store/hooks';
import { DesignInventoryView } from '@/features/design/DesignInventoryView';
import { TokensView } from '@/features/tokens/TokensView';
import { AssetsView } from '@/features/assets/AssetsView';
import { CollectionsView } from '@/features/collections/CollectionsView';
import { InspectorView } from '@/features/inspector/InspectorView';
import { OverviewView } from '@/features/overview/OverviewView';
import { PlannedFeatureView } from '@/features/planned/PlannedFeatureView';
import { PLANNED_FEATURES } from '@/features/planned/plannedFeatures';
import { SettingsView } from '@/features/settings/SettingsView';
import { applyTheme } from '@/shared/lib/theme';
import { toTokenExport } from '@/core/domain/tokens/design-tokens';
import { useAppServices } from '@/shared/services/app-services';
import { SidePanelShell } from '@/sidepanel/SidePanelShell';

export function App() {
  const services = useAppServices();
  const sessionState = useSessionState();
  const inspectorState = useInspectorState();
  const designInventoryState = useDesignInventoryState();
  const assetInventoryState = useAssetInventoryState();
  const tokenState = useTokenState();
  const collectionsState = useCollectionsState();
  const settingsState = useSettingsState();
  const [view, setView] = useState<ViewId>(DEFAULT_VIEW);

  useEffect(() => {
    applyTheme(settingsState.settings.theme, document.documentElement);
  }, [settingsState.settings.theme]);

  useEffect(() => {
    document.title = `${VIEW_TITLES[view]} · PixelSync Inspector`;
  }, [view]);

  useEffect(() => {
    // No cleanup: React StrictMode remounts must not tear down the live session.
    void services.settings.load();
    void services.session.connect();
  }, [services]);

  useEffect(() => {
    const sessionId = sessionState.phase === 'connected' ? sessionState.sessionId : null;
    services.inspector.setSession(sessionId);
    services.designInventory.setSession(sessionId);
    services.assetInventory.setSession(sessionId);
  }, [
    services.assetInventory,
    services.designInventory,
    services.inspector,
    sessionState.phase,
    sessionState.sessionId,
  ]);

  useEffect(() => {
    services.tokens.setInventory(designInventoryState.inventory);
  }, [designInventoryState.inventory, services.tokens]);

  const handleConnect = (): void => {
    void services.session.connect(true);
  };

  const renderView = (): ReactNode => {
    switch (view) {
      case 'overview':
        return <OverviewView state={sessionState} onConnect={handleConnect} />;
      case 'inspector':
        return (
          <InspectorView
            sessionState={sessionState}
            inspector={inspectorState}
            onStartPicker={() => {
              void services.inspector.startPicker();
            }}
            onStopPicker={() => {
              void services.inspector.stopPicker();
            }}
            onStepPicker={(direction) => {
              void services.inspector.stepPicker(direction);
            }}
            onConfirmPicker={() => {
              void services.inspector.confirmPicker();
            }}
            onInspectElement={(elementId) => {
              void services.inspector.inspectElement(elementId);
            }}
            onClearSelection={() => {
              void services.inspector.clearSelection();
            }}
            onDismissError={() => {
              services.inspector.dismissError();
            }}
          />
        );
      case 'colors':
      case 'typography':
      case 'spacing':
        return (
          <DesignInventoryView
            mode={view}
            sessionState={sessionState}
            inventoryState={designInventoryState}
            onRefresh={() => {
              void services.designInventory.refresh();
            }}
          />
        );
      case 'tokens':
        return (
          <TokensView
            sessionState={sessionState}
            inventoryState={designInventoryState}
            tokenState={tokenState}
            onGenerate={() => {
              services.tokens.generate();
            }}
            onRename={(tokenId, name) => {
              services.tokens.rename(tokenId, name);
            }}
            onFormatChange={(format) => {
              services.tokens.setFormat(format);
            }}
          />
        );
      case 'assets':
        return (
          <AssetsView
            sessionState={sessionState}
            assetState={assetInventoryState}
            onRefresh={() => {
              void services.assetInventory.refresh();
            }}
          />
        );
      case 'collections':
        return (
          <CollectionsView
            collections={collectionsState}
            tokenState={tokenState}
            onLoad={() => {
              void services.collections.load();
            }}
            onSave={(name) => {
              if (tokenState.tokenSet) {
                void services.collections.saveTokenExport(name, toTokenExport(tokenState.tokenSet));
              }
            }}
            onRemove={(id) => {
              void services.collections.remove(id);
            }}
            onClearNotice={() => {
              services.collections.clearNotice();
            }}
          />
        );
      case 'settings':
        return (
          <SettingsView
            state={settingsState}
            onSelectTheme={(theme) => {
              void services.settings.setTheme(theme);
            }}
            onDismissSaveError={services.settings.clearSaveError}
          />
        );
      default:
        return (
          <PlannedFeatureView
            feature={PLANNED_FEATURES[view]}
            onBackToOverview={() => {
              setView('overview');
            }}
          />
        );
    }
  };

  return (
    <SidePanelShell
      activeView={view}
      sessionState={sessionState}
      onNavigate={setView}
      onOpenSettings={() => {
        setView('settings');
      }}
      onOpenExport={() => {
        setView('tokens');
      }}
    >
      {renderView()}
    </SidePanelShell>
  );
}
