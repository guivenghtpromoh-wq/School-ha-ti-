import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readProjectFile = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

describe('mobile accessibility foundations', () => {
  it('keeps shared mobile controls and primary navigation at 48px minimum', () => {
    const css = readProjectFile('../../src/mobile-accessibility.css');
    expect(css).toContain('.mobile-action {\n    min-height: 48px;');
    expect(css).toContain('.mobile-field {\n    min-height: 48px;');
    expect(css).toContain('.n10-dashboard-nav-item {\n    min-height: 48px;');
    expect(css).toContain('.n10-mobile-dock button {\n    min-height: 48px;');
    expect(css).toContain('[data-school-auth] :where(input, select, textarea)');
    expect(css).toContain('font-size: 16px;');
  });

  it('provides keyboard skip navigation in school and platform dashboards', () => {
    const schoolDashboard = readProjectFile('../../src/components/dashboard/DashboardLayout.tsx');
    const platformDashboard = readProjectFile('../../src/components/platform/PlatformAdminLayout.tsx');

    expect(schoolDashboard).toContain('href="#main-content"');
    expect(schoolDashboard).toContain('id="main-content" tabIndex={-1}');
    expect(platformDashboard).toContain('href="#platform-main-content"');
    expect(platformDashboard).toContain('id="platform-main-content" tabIndex={-1}');

    const campusLink = readProjectFile('../../src/campuslink/CampusLinkApp.tsx');
    expect(campusLink).toContain('href="#cl-main"');
    expect(campusLink).toContain('id="cl-main" tabIndex={-1}');
    expect(campusLink).toContain('href="#cl-platform-main"');

    const documents = readProjectFile('../../src/components/direction/DocumentsManager.tsx');
    expect(documents).toContain('aria-label={ht ?');
    expect(documents).toContain('rel="noopener noreferrer"');
    expect(documents).toContain('min-h-12 shrink-0');

    const auth = readProjectFile('../../src/components/auth/AuthScreen.tsx');
    expect(auth).toContain('href="#auth-main-content"');
    expect(auth).toContain('id="auth-main-content" tabIndex={-1}');

    const onboarding = readProjectFile('../../src/components/onboarding/OnboardingScreen.tsx');
    expect(onboarding).toContain('href="#onboarding-main-content"');
    expect(onboarding).toContain('id="onboarding-main-content" tabIndex={-1}');
  });

  it('preserves a clearly visible keyboard focus indicator', () => {
    const css = readProjectFile('../../src/mobile-accessibility.css');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('outline: 3px solid var(--sh-focus');
    expect(css).toContain('outline-offset: 3px');

    const reportCards = readProjectFile('../../src/components/academic/ReportCardsManager.tsx');
    const finance = readProjectFile('../../src/components/finance/CashFinance.tsx');
    expect(reportCards).toContain('data-print-root="report-cards"');
    expect(reportCards).toContain('n10-report-table');
    expect(finance).toContain('data-print-root="receipt"');
    expect(css).toContain('@page report-cards');
    expect(css).toContain('@page receipt');
    expect(css).toContain('body[data-print-target="report-cards"] *');
    expect(css).toContain('body[data-print-target="receipt"] *');

    const print = readProjectFile('../../src/utils/print.ts');
    expect(print).toContain("body.dataset.printTarget = section");
    expect(print).toContain("window.addEventListener('afterprint', cleanup)");
    expect(reportCards).toContain("printSection('report-cards')");
    expect(finance).toContain("printSection('receipt')");
  });
});
