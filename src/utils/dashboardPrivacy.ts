export type KpiCardKey = 'cashAndBank' | 'income' | 'expense' | 'netCashFlow';

export type KpiPrivacyMap = Record<KpiCardKey, boolean>;

export const KPI_PRIVACY_STORAGE_KEY = 'ucup_finance_kpi_privacy_v1';

export const DEFAULT_KPI_PRIVACY: KpiPrivacyMap = {
  cashAndBank: false,
  income: false,
  expense: false,
  netCashFlow: false,
};

export function isAllKpiHidden(map: KpiPrivacyMap): boolean {
  return map.cashAndBank && map.income && map.expense && map.netCashFlow;
}

export function toggleAllKpiPrivacy(map: KpiPrivacyMap): KpiPrivacyMap {
  const nextHidden = !isAllKpiHidden(map);
  return {
    cashAndBank: nextHidden,
    income: nextHidden,
    expense: nextHidden,
    netCashFlow: nextHidden,
  };
}

export function toggleSingleKpiPrivacy(map: KpiPrivacyMap, key: KpiCardKey): KpiPrivacyMap {
  return {
    ...map,
    [key]: !map[key],
  };
}

export function loadKpiPrivacyState(): KpiPrivacyMap {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_KPI_PRIVACY };
    const raw = localStorage.getItem(KPI_PRIVACY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KPI_PRIVACY };
    const parsed = JSON.parse(raw) as Partial<KpiPrivacyMap>;
    return {
      cashAndBank: Boolean(parsed.cashAndBank),
      income: Boolean(parsed.income),
      expense: Boolean(parsed.expense),
      netCashFlow: Boolean(parsed.netCashFlow),
    };
  } catch {
    return { ...DEFAULT_KPI_PRIVACY };
  }
}

export function saveKpiPrivacyState(map: KpiPrivacyMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KPI_PRIVACY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}
