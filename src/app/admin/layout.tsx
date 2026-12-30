import { auth } from "@/lib/auth";
import { bigProjectsEnabled } from "@/lib/bigProjects";
import { DashboardShell } from "@/components/dashboard/DashboardShell";

// Most-used first; pro approvals together at the top. `section` starts a group (a small heading in the menu).
const NAV: { href: string; label: string; section?: string }[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/verification", label: "Verification queue", section: "Pros & approvals" },
  { href: "/admin/providers", label: "Providers" },
  { href: "/admin/trades", label: "Trade approvals" },
  { href: "/admin/documents", label: "Pro documents" },
  { href: "/admin/jobs", label: "Jobs", section: "Daily work" },
  { href: "/admin/projects", label: "Big Projects" },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/payment-checks", label: "Payment checks" },
  { href: "/admin/disputes", label: "Disputes" },
  { href: "/admin/guarantee", label: "Guarantee claims" },
  { href: "/admin/flags", label: "Flags" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/wallets", label: "Pro Wallets", section: "Pro money" },
  { href: "/admin/topups", label: "Top-ups" },
  { href: "/admin/payouts", label: "Payouts" },
  { href: "/admin/pro-leads", label: "Pro Leads", section: "Leads & growth" },
  { href: "/admin/leads", label: "Leads (Google Places)" },
  { href: "/admin/referrals", label: "Referrals" },
  { href: "/admin/waitlist", label: "Early list" },
  { href: "/admin/business-waitlist", label: "Business Waitlist" },
  { href: "/admin/visit-charges", label: "Visit charges", section: "Prices & charges" },
  { href: "/admin/cancel-fees", label: "Cancellation fees" },
  { href: "/admin/price-guide", label: "Price guide" },
  { href: "/admin/price-benchmarks", label: "Price Benchmarks" },
  { href: "/admin/maintenance-plans", label: "Maintenance Plans" },
  { href: "/admin/honesty", label: "Honesty cards" },
  { href: "/admin/categories", label: "Categories", section: "Services & places" },
  { href: "/admin/areas", label: "Areas" },
  { href: "/admin/zones", label: "Zone dashboard" },
  { href: "/admin/markets", label: "Markets & Launch" },
  { href: "/admin/locales", label: "Countries & Localization" },
  { href: "/admin/exchange-rates", label: "Exchange Rates" },
  { href: "/admin/address-search", label: "Google address search" },
  { href: "/admin/analytics", label: "Analytics", section: "Reports" },
  { href: "/admin/durations", label: "Job Durations" },
  { href: "/admin/accounting/reports", label: "Financial Reports" },
  { href: "/admin/accounting/chart-of-accounts", label: "Chart of Accounts" },
  { href: "/admin/accounting/journal", label: "General Journal" },
  { href: "/admin/accounting/ledger", label: "General Ledger" },
  { href: "/admin/settings", label: "Settings", section: "System" },
  { href: "/admin/reset", label: "Reset / wipe test data" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  // Reviewers (SUPPORT) only see the verification queue.
  const navItems = session?.user?.role === "SUPPORT" ? NAV.filter((n) => n.href === "/admin/verification") : NAV.filter((n) => n.href !== "/admin/projects" || bigProjectsEnabled());
  return (
    <DashboardShell brand="Servigic Admin" navItems={navItems} userLabel={session?.user?.name ?? ""}>
      {children}
    </DashboardShell>
  );
}
