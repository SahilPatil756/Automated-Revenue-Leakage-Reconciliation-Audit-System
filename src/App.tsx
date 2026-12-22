import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Database,
  Download,
  FileBarChart2,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Percent,
  RotateCcw,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { AnomalyLabView } from './components/AnomalyLabView';
import { DataIngestionView } from './components/DataIngestionView';
import { FeeAuditView } from './components/FeeAuditView';
import { LeakageCasesView } from './components/LeakageCasesView';
import { OverviewView } from './components/OverviewView';
import { PowerBiSpecView } from './components/PowerBiSpecView';
import { ReconciliationView } from './components/ReconciliationView';
import { RefundWebhookDiscountView } from './components/RefundWebhookDiscountView';
import { ReportsConfigView } from './components/ReportsConfigView';
import { SqlStudioView } from './components/SqlStudioView';
import { runAuditPipeline } from './engine/auditEngine';
import type { CurrencyCode } from './engine/decimal';
import { generateAuditPdfReport } from './engine/exports';
import { DEFAULT_AUDIT_CONFIG, generateSyntheticDataset } from './engine/syntheticGenerator';
import type { AuditConfig, FindingStatus } from './engine/types';

type NavId =
  | 'overview'
  | 'reconciliation'
  | 'fees'
  | 'refunds'
  | 'leakage'
  | 'anomalies'
  | 'ingestion'
  | 'sql'
  | 'powerbi'
  | 'reports';

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: NavId; title: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    label: 'Audit Dashboards',
    items: [
      { id: 'overview', title: 'Executive Overview', icon: LayoutDashboard },
      { id: 'reconciliation', title: 'Reconciliation', icon: GitCompareArrows },
      { id: 'fees', title: 'Fee Audit', icon: Percent },
      { id: 'refunds', title: 'Refunds & Promo', icon: RotateCcw },
      { id: 'leakage', title: 'Leakage & Cases', icon: ShieldAlert },
    ],
  },
  {
    label: 'Engineering & BI',
    items: [
      { id: 'anomalies', title: 'Anomaly Lab', icon: Activity },
      { id: 'ingestion', title: 'Data Ingestion', icon: Upload },
      { id: 'sql', title: 'SQL Studio', icon: Database },
      { id: 'powerbi', title: 'Power BI Spec', icon: BarChart3 },
      { id: 'reports', title: 'Reports & Config', icon: FileBarChart2 },
    ],
  },
];

const NAV_TITLE: Record<NavId, string> = {
  overview: 'Executive Overview',
  reconciliation: 'Reconciliation',
  fees: 'Fee Audit',
  refunds: 'Refunds & Promo',
  leakage: 'Leakage & Cases',
  anomalies: 'Anomaly Lab',
  ingestion: 'Data Ingestion',
  sql: 'SQL Studio',
  powerbi: 'Power BI Spec',
  reports: 'Reports & Config',
};

const STORAGE_OVERRIDES_KEY = 'revenueguard_status_overrides_v1';

export default function App() {
  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [config, setConfig] = useState<AuditConfig>(DEFAULT_AUDIT_CONFIG);
  const [datasetVersion, setDatasetVersion] = useState(0);

  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, { status: FindingStatus; recovered_amount_minor?: number }>
  >(() => {
    try {
      const raw = localStorage.getItem(STORAGE_OVERRIDES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_OVERRIDES_KEY, JSON.stringify(statusOverrides));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [statusOverrides]);

  const dataset = useMemo(
    () => generateSyntheticDataset(config),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      datasetVersion,
      config.seed,
      config.transactionCount,
      config.anomalyRatePercent,
      config.isCleanMode,
      config.roundingRule,
    ]
  );

  const audit = useMemo(
    () => runAuditPipeline(dataset, config, statusOverrides),
    [dataset, config, statusOverrides]
  );

  const handleUpdateConfig = (patch: Partial<AuditConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateStatus = (findingId: string, nextStatus: FindingStatus) => {
    setStatusOverrides((prev) => ({
      ...prev,
      [findingId]: { status: nextStatus },
    }));
  };

  const handleResetOverrides = () => {
    setStatusOverrides({});
  };

  const handleRegenerate = () => {
    setStatusOverrides({});
    setDatasetVersion((v) => v + 1);
  };

  const renderContent = () => {
    switch (activeNav) {
      case 'overview':
        return (
          <OverviewView
            currency={currency}
            dataset={dataset}
            audit={audit}
            onNavigate={(tab) => setActiveNav(tab as NavId)}
          />
        );
      case 'reconciliation':
        return <ReconciliationView currency={currency} audit={audit} />;
      case 'fees':
        return <FeeAuditView currency={currency} dataset={dataset} audit={audit} />;
      case 'refunds':
        return <RefundWebhookDiscountView currency={currency} audit={audit} />;
      case 'leakage':
        return (
          <LeakageCasesView
            currency={currency}
            audit={audit}
            onUpdateStatus={handleUpdateStatus}
          />
        );
      case 'anomalies':
        return (
          <AnomalyLabView
            currency={currency}
            audit={audit}
            config={config}
            onUpdateConfig={handleUpdateConfig}
          />
        );
      case 'ingestion':
        return <DataIngestionView />;
      case 'sql':
        return <SqlStudioView currency={currency} audit={audit} />;
      case 'powerbi':
        return <PowerBiSpecView dataset={dataset} audit={audit} />;
      case 'reports':
        return (
          <ReportsConfigView
            currency={currency}
            dataset={dataset}
            audit={audit}
            config={config}
            onUpdateConfig={handleUpdateConfig}
            onRegenerate={handleRegenerate}
            onResetOverrides={handleResetOverrides}
          />
        );
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[248px]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-100 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveNav('overview');
            setMobileMenuOpen(false);
          }}
          className="text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          RevenueGuard
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-2 text-[11px] font-medium text-slate-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 text-[#1D4ED8] font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed shrink-0">
        Analytical auditing platform only. Does not initiate real payments or ledger postings.
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 whitespace-nowrap">
              <span className="text-slate-400 hidden sm:inline">RevenueGuard</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {NAV_TITLE[activeNav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              aria-label="Select isolated audit currency"
              className="px-2.5 py-1.5 text-xs font-mono font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 whitespace-nowrap"
            >
              <option value="USD">USD ($)</option>
              <option value="INR">INR (₹)</option>
              <option value="EUR">EUR (€)</option>
            </select>
            <button
              type="button"
              onClick={() => generateAuditPdfReport('MONTHLY', currency, dataset, audit)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderContent()}
        </main>
      </div>
    </div>
  );
}
