import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  XCircle,
  Clock,
} from 'lucide-react';

interface AdminDashboardProps {
  onReturnHome: () => void;
  onBookUpdated: () => void;
}

type AdminTab = 'overview' | 'payments' | 'downloads' | 'book' | 'emails';
type PaymentFilter = 'all' | 'success' | 'pending' | 'failed';

interface AdminPaymentRow {
  id: number;
  reference: string;
  email: string;
  amountNgn: number;
  currency: string;
  status: 'pending' | 'success' | 'failed';
  paystack_status: string | null;
  gateway_response: string | null;
  channel: string | null;
  paid_at: string | null;
  created_at: string;
  confirmation_email_sent: number;
  latestToken: {
    id: number;
    expiresAt: string;
    revoked: boolean;
    downloadCount: number;
    lastDownloadedAt: string | null;
  } | null;
}

interface AdminTokenRow {
  id: number;
  paymentId: number;
  reference: string;
  email: string;
  expiresAt: string;
  revoked: boolean;
  expired: boolean;
  downloadCount: number;
  lastDownloadedAt: string | null;
  createdAt: string;
}

interface AdminDownloadLogRow {
  id: number;
  reference: string | null;
  email: string | null;
  outcome: string;
  ip_address: string | null;
  created_at: string;
}

interface AdminEmailLogRow {
  id: number;
  recipient: string;
  subject: string;
  email_type: string;
  reference: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
}

interface AdminOverviewData {
  metrics: {
    totalSales: number;
    totalRevenueNgn: number;
    successfulCount: number;
    failedCount: number;
    pendingCount: number;
    totalDownloads: number;
    activeTokensCount: number;
  };
  book: {
    title: string;
    subtitle: string;
    author: string;
    isbn: string;
    publisher: string;
    publicationDate: string;
    pageCount: number;
    priceNgn: number;
    currency: string;
    description: string;
    downloadTtlHours: number;
    activePdfFilename: string;
    activePdfSizeBytes: number;
    activePdfSha256: string;
    activePdfUpdatedAt: string;
  };
  payments: AdminPaymentRow[];
  tokens: AdminTokenRow[];
  downloadLogs: AdminDownloadLogRow[];
  emailLogs: AdminEmailLogRow[];
  configStatus: {
    paystackConfigured: boolean;
    smtpConfigured: boolean;
    envManagedAdmin: boolean;
  };
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onReturnHome,
  onBookUpdated,
}) => {
  // Token kept strictly in React memory (never persisted in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Payments filter
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');

  // Book info form state
  const [bookForm, setBookForm] = useState({
    title: '',
    subtitle: '',
    author: '',
    isbn: '',
    publisher: '',
    publicationDate: '',
    pageCount: 54,
    description: '',
    downloadTtlHours: 24,
  });
  const [savingBook, setSavingBook] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);

  useEffect(() => {
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data: { requiresSetup: boolean }) => {
        setRequiresSetup(Boolean(data.requiresSetup));
        setAuthChecking(false);
      })
      .catch(() => {
        setAuthChecking(false);
      });
  }, []);

  const fetchOverview = useCallback(async (token: string) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setAdminToken(null);
        setLoadingData(false);
        return;
      }
      const data = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setDataError(data.error || 'Failed to load admin overview.');
        setLoadingData(false);
        return;
      }
      setOverview(data);
      setBookForm({
        title: data.book.title,
        subtitle: data.book.subtitle,
        author: data.book.author,
        isbn: data.book.isbn,
        publisher: data.book.publisher,
        publicationDate: data.book.publicationDate,
        pageCount: data.book.pageCount,
        description: data.book.description,
        downloadTtlHours: data.book.downloadTtlHours,
      });
      setLoadingData(false);
    } catch {
      setDataError('Network error loading dashboard.');
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (adminToken) {
      fetchOverview(adminToken);
    }
  }, [adminToken, fetchOverview]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not complete admin setup.');
        setAuthSubmitting(false);
        return;
      }
      setRequiresSetup(false);
      setAdminToken(data.token);
      setPassword('');
      setConfirmPassword('');
      setAuthSubmitting(false);
    } catch {
      setAuthError('Network error during setup.');
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        token?: string;
        requiresSetup?: boolean;
        error?: string;
      };
      if (data.requiresSetup) {
        setRequiresSetup(true);
      }
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Invalid password.');
        setAuthSubmitting(false);
        return;
      }
      setAdminToken(data.token);
      setPassword('');
      setAuthSubmitting(false);
    } catch {
      setAuthError('Network error during login.');
      setAuthSubmitting(false);
    }
  };

  const filteredPayments = useMemo(() => {
    if (!overview) return [];
    const q = paymentSearch.trim().toLowerCase();
    return overview.payments.filter((p) => {
      if (paymentFilter !== 'all' && p.status !== paymentFilter) return false;
      if (!q) return true;
      return (
        p.email.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q)
      );
    });
  }, [overview, paymentFilter, paymentSearch]);

  const handleVerifyPending = async (reference: string) => {
    if (!adminToken) return;
    setActionNotice(null);
    const res = await fetch(`/api/admin/payments/${encodeURIComponent(reference)}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = (await res.json()) as { verified?: boolean; error?: string };
    if (res.ok && data.verified) {
      setActionNotice(`Verified transaction ${reference} as successful.`);
    } else {
      setActionNotice(data.error || `Transaction ${reference} is not successful on Paystack.`);
    }
    await fetchOverview(adminToken);
  };

  const handleReissueToken = async (reference: string, resendEmail: boolean) => {
    if (!adminToken) return;
    setActionNotice(null);
    const res = await fetch(
      `/api/admin/payments/${encodeURIComponent(reference)}/reissue-token`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ resendEmail }),
      }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      downloadUrl?: string;
      emailStatus?: string;
      error?: string;
    };
    if (res.ok && data.ok) {
      setActionNotice(
        `New download link generated for ${reference}: ${window.location.origin}${data.downloadUrl}${
          resendEmail ? ` (email status: ${data.emailStatus})` : ''
        }`
      );
      await fetchOverview(adminToken);
    } else {
      setActionNotice(data.error || 'Could not reissue link.');
    }
  };

  const handleRevokeToken = async (tokenId: number) => {
    if (!adminToken) return;
    setActionNotice(null);
    const res = await fetch(`/api/admin/tokens/${tokenId}/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setActionNotice(`Download authorization #${tokenId} revoked.`);
      await fetchOverview(adminToken);
    }
  };

  const handleSaveBookInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingBook(true);
    setActionNotice(null);
    try {
      const res = await fetch('/api/admin/book', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bookForm),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionNotice(data.error || 'Could not save book information.');
      } else {
        setActionNotice('Book information and download expiry settings updated.');
        onBookUpdated();
        await fetchOverview(adminToken);
      }
    } finally {
      setSavingBook(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !selectedPdfFile) return;
    setUploadingPdf(true);
    setActionNotice(null);
    try {
      const formData = new FormData();
      formData.append('pdf', selectedPdfFile);
      const res = await fetch('/api/admin/ebook/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: formData,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionNotice(data.error || 'PDF upload failed.');
      } else {
        setActionNotice('Active ebook PDF updated securely in private storage.');
        setSelectedPdfFile(null);
        onBookUpdated();
        await fetchOverview(adminToken);
      }
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleAdminDownloadPdf = async () => {
    if (!adminToken || !overview) return;
    const res = await fetch('/api/admin/ebook/download', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) {
      setActionNotice('Failed to download active PDF.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = overview.book.activePdfFilename || 'Not_Alone_-_Adebayo_Akinrinola.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F5F5F4] flex items-center justify-center p-6">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#D4D4D8] border-t-[#E85D04]" />
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#F5F5F4] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-[#E4E4E7] bg-white p-8">
          <button
            type="button"
            onClick={onReturnHome}
            className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Storefront
          </button>

          <div className="flex items-center gap-2 text-[#E85D04]">
            <KeyRound className="h-4 w-4" />
            <span className="text-xs font-semibold tracking-wider uppercase">
              {requiresSetup ? 'Initial Admin Setup' : 'Store Administration'}
            </span>
          </div>

          <h1 className="mt-2 font-display text-3xl font-semibold text-[#18181B]">
            {requiresSetup ? 'Claim Admin Password' : 'Admin Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-[#52525B]">
            {requiresSetup
              ? 'Create the administrator password to manage sales, Paystack payments, download records, and book files.'
              : 'Enter your administrator password to access sales, payments, and ebook management.'}
          </p>

          <form
            onSubmit={requiresSetup ? handleSetupSubmit : handleLoginSubmit}
            className="mt-6 space-y-4"
          >
            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-[#18181B]">
                {requiresSetup ? 'New Admin Password (min 8 chars)' : 'Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 block w-full rounded-md border border-[#D4D4D8] px-3.5 py-2.5 text-sm text-[#18181B] focus:border-[#E85D04] focus:outline-2 focus:outline-[#E85D04]/25"
              />
            </div>

            {requiresSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-sm font-medium text-[#18181B]"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-[#D4D4D8] px-3.5 py-2.5 text-sm text-[#18181B] focus:border-[#E85D04] focus:outline-2 focus:outline-[#E85D04]/25"
                />
              </div>
            )}

            {authError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full min-h-[44px] rounded-md bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Please wait...'
                : requiresSetup
                ? 'Set Password & Open Dashboard'
                : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview & Sales', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'payments', label: 'Payments & Customers', icon: <FileText className="h-4 w-4" /> },
    { id: 'downloads', label: 'Download Records', icon: <Download className="h-4 w-4" /> },
    { id: 'book', label: 'Book & PDF File', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'emails', label: 'Email Logs', icon: <Mail className="h-4 w-4" /> },
  ];

  const tabTitle = navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[#F5F5F4] text-[#18181B] flex flex-col lg:flex-row">
      {/* Left Sidebar (240px–260px) */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#E4E4E7] bg-white flex flex-col">
        <div className="px-5 py-5 border-b border-[#E4E4E7]">
          <p className="font-display text-2xl font-bold text-[#18181B]">NOT ALONE</p>
          <p className="text-xs text-[#71717A] mt-0.5">Store Operations Console</p>
        </div>

        <nav className="flex lg:flex-col gap-1 p-3 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="mt-auto hidden lg:block p-4 border-t border-[#E4E4E7] space-y-2">
          <button
            type="button"
            onClick={onReturnHome}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#52525B] hover:bg-[#F4F4F5] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            View Public Storefront
          </button>
          <button
            type="button"
            onClick={() => setAdminToken(null)}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#18181B] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E4E4E7] px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="text-sm text-[#71717A] truncate">
            <span>Admin</span>
            <span className="mx-2">/</span>
            <span className="font-semibold text-[#18181B]">{tabTitle}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => adminToken && fetchOverview(adminToken)}
              disabled={loadingData}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onReturnHome}
              className="lg:hidden inline-flex min-h-[36px] items-center rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs font-medium text-[#18181B] whitespace-nowrap shrink-0"
            >
              Storefront
            </button>
          </div>
        </header>

        <main className="p-6 max-w-6xl w-full space-y-6">
          {dataError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {dataError}
            </div>
          )}

          {actionNotice && (
            <div className="rounded-lg border border-[#E4E4E7] bg-white px-4 py-3 text-xs text-[#18181B] flex items-center justify-between gap-4">
              <span className="break-all">{actionNotice}</span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                className="text-[#71717A] hover:text-[#18181B] shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {!overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-lg border border-[#E4E4E7] bg-white animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-lg border border-[#E4E4E7] bg-white p-5">
                      <p className="text-xs font-medium text-[#71717A]">Total Sales</p>
                      <p className="mt-2 font-mono text-2xl font-semibold text-[#18181B] tabular-nums">
                        {overview.metrics.totalSales}
                      </p>
                      <p className="mt-1 text-xs text-[#71717A] tabular-nums">
                        {overview.metrics.failedCount} failed · {overview.metrics.pendingCount} pending
                      </p>
                    </div>

                    <div className="rounded-lg border border-[#E4E4E7] bg-white p-5">
                      <p className="text-xs font-medium text-[#71717A]">Total Revenue</p>
                      <p className="mt-2 font-mono text-2xl font-semibold text-[#18181B] tabular-nums">
                        ₦{overview.metrics.totalRevenueNgn.toLocaleString('en-NG')}
                      </p>
                      <p className="mt-1 text-xs text-[#71717A]">NGN · ₦7,500 per copy</p>
                    </div>

                    <div className="rounded-lg border border-[#E4E4E7] bg-white p-5">
                      <p className="text-xs font-medium text-[#71717A]">Completed Downloads</p>
                      <p className="mt-2 font-mono text-2xl font-semibold text-[#18181B] tabular-nums">
                        {overview.metrics.totalDownloads}
                      </p>
                      <p className="mt-1 text-xs text-[#71717A] tabular-nums">
                        {overview.metrics.activeTokensCount} active links
                      </p>
                    </div>

                    <div className="rounded-lg border border-[#E4E4E7] bg-white p-5">
                      <p className="text-xs font-medium text-[#71717A]">Link Expiry Window</p>
                      <p className="mt-2 font-mono text-2xl font-semibold text-[#18181B] tabular-nums">
                        {overview.book.downloadTtlHours}h
                      </p>
                      <p className="mt-1 text-xs text-[#71717A]">Configurable in Book &amp; PDF</p>
                    </div>
                  </div>

                  {/* Environment Configuration Summary */}
                  <div className="rounded-lg border border-[#E4E4E7] bg-white p-5">
                    <h2 className="text-sm font-semibold text-[#18181B]">
                      Gateway &amp; Delivery Configuration
                    </h2>
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div className="flex items-center gap-2.5">
                        {overview.configStatus.paystackConfigured ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                        )}
                        <span>
                          Paystack Secret Key:{' '}
                          <strong>
                            {overview.configStatus.paystackConfigured
                              ? 'Configured'
                              : 'Missing PAYSTACK_SECRET_KEY'}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {overview.configStatus.smtpConfigured ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                        )}
                        <span>
                          Email SMTP:{' '}
                          <strong>
                            {overview.configStatus.smtpConfigured
                              ? 'Configured'
                              : 'Not configured (logged locally)'}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>
                          Active PDF:{' '}
                          <strong className="font-mono">{overview.book.activePdfFilename}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Recent Payments */}
                  <div className="rounded-lg border border-[#E4E4E7] bg-white overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#18181B]">Recent Transactions</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('payments')}
                        className="text-xs font-medium text-[#E85D04] hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    {overview.payments.length === 0 ? (
                      <div className="p-8 text-center text-sm text-[#71717A]">
                        No transactions recorded yet. Purchases initialized via Paystack will appear
                        here.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#71717A]">
                            <tr>
                              <th className="px-5 py-3 font-medium">Reference</th>
                              <th className="px-5 py-3 font-medium">Customer Email</th>
                              <th className="px-5 py-3 font-medium text-right">Amount</th>
                              <th className="px-5 py-3 font-medium">Status</th>
                              <th className="px-5 py-3 font-medium">Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7]">
                            {overview.payments.slice(0, 8).map((p) => (
                              <tr key={p.id} className="hover:bg-[#FAFAFA]">
                                <td className="px-5 py-3 font-mono text-[#18181B]">{p.reference}</td>
                                <td className="px-5 py-3 text-[#18181B]">{p.email}</td>
                                <td className="px-5 py-3 text-right font-mono tabular-nums">
                                  ₦{p.amountNgn.toLocaleString('en-NG')}
                                </td>
                                <td className="px-5 py-3">
                                  <StatusLabel status={p.status} />
                                </td>
                                <td className="px-5 py-3 font-mono text-[#71717A] tabular-nums">
                                  {new Date(p.created_at).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'payments' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="h-4 w-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={paymentSearch}
                        onChange={(e) => setPaymentSearch(e.target.value)}
                        placeholder="Search by email or reference..."
                        className="w-full rounded-md border border-[#D4D4D8] bg-white pl-9 pr-3 py-2 text-xs text-[#18181B] focus:border-[#E85D04] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1 rounded-lg bg-[#E4E4E7]/70 p-1">
                      {(['all', 'success', 'pending', 'failed'] as PaymentFilter[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setPaymentFilter(f)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            paymentFilter === f
                              ? 'bg-white text-[#18181B] shadow-xs'
                              : 'text-[#52525B] hover:text-[#18181B]'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#E4E4E7] bg-white overflow-hidden">
                    {filteredPayments.length === 0 ? (
                      <div className="p-10 text-center text-sm text-[#71717A]">
                        No matching payments found.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#71717A]">
                            <tr>
                              <th className="px-4 py-3 font-medium">Reference</th>
                              <th className="px-4 py-3 font-medium">Customer Email</th>
                              <th className="px-4 py-3 font-medium text-right">Amount</th>
                              <th className="px-4 py-3 font-medium">Status</th>
                              <th className="px-4 py-3 font-medium">Gateway Info</th>
                              <th className="px-4 py-3 font-medium">Downloads</th>
                              <th className="px-4 py-3 font-medium text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7]">
                            {filteredPayments.map((p) => (
                              <tr key={p.id} className="hover:bg-[#FAFAFA]">
                                <td className="px-4 py-3 font-mono text-[#18181B]">
                                  {p.reference}
                                </td>
                                <td className="px-4 py-3 text-[#18181B]">{p.email}</td>
                                <td className="px-4 py-3 text-right font-mono tabular-nums">
                                  ₦{p.amountNgn.toLocaleString('en-NG')}
                                </td>
                                <td className="px-4 py-3">
                                  <StatusLabel status={p.status} />
                                </td>
                                <td className="px-4 py-3 text-[#52525B] max-w-[200px] truncate">
                                  {p.gateway_response || p.paystack_status || 'Awaiting checkout'}
                                </td>
                                <td className="px-4 py-3 font-mono tabular-nums text-[#52525B]">
                                  {p.latestToken ? p.latestToken.downloadCount : 0}
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                                  {p.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => handleVerifyPending(p.reference)}
                                      className="rounded border border-[#D4D4D8] px-2.5 py-1 text-[11px] font-medium text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer"
                                    >
                                      Verify Paystack
                                    </button>
                                  )}
                                  {p.status === 'success' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleReissueToken(p.reference, false)}
                                        className="rounded border border-[#D4D4D8] px-2.5 py-1 text-[11px] font-medium text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer"
                                      >
                                        New Link
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleReissueToken(p.reference, true)}
                                        className="rounded bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#27272A] cursor-pointer"
                                      >
                                        Resend Email
                                      </button>
                                    </>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'downloads' && (
                <div className="space-y-6">
                  <div className="rounded-lg border border-[#E4E4E7] bg-white overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#E4E4E7]">
                      <h2 className="text-sm font-semibold text-[#18181B]">
                        Issued Download Authorizations
                      </h2>
                    </div>
                    {overview.tokens.length === 0 ? (
                      <div className="p-8 text-center text-sm text-[#71717A]">
                        No download tokens have been issued yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#71717A]">
                            <tr>
                              <th className="px-4 py-3 font-medium">Reference</th>
                              <th className="px-4 py-3 font-medium">Customer Email</th>
                              <th className="px-4 py-3 font-medium text-right">Downloads</th>
                              <th className="px-4 py-3 font-medium">State</th>
                              <th className="px-4 py-3 font-medium">Expires At</th>
                              <th className="px-4 py-3 font-medium text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7]">
                            {overview.tokens.map((t) => (
                              <tr key={t.id} className="hover:bg-[#FAFAFA]">
                                <td className="px-4 py-3 font-mono">{t.reference}</td>
                                <td className="px-4 py-3">{t.email}</td>
                                <td className="px-4 py-3 text-right font-mono tabular-nums">
                                  {t.downloadCount}
                                </td>
                                <td className="px-4 py-3">
                                  {t.revoked ? (
                                    <span className="text-red-700 font-medium">Revoked</span>
                                  ) : t.expired ? (
                                    <span className="text-amber-700 font-medium">Expired</span>
                                  ) : (
                                    <span className="text-emerald-700 font-medium">Active</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 font-mono text-[#71717A] tabular-nums">
                                  {new Date(t.expiresAt).toLocaleString()}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {!t.revoked && !t.expired && (
                                    <button
                                      type="button"
                                      onClick={() => handleRevokeToken(t.id)}
                                      className="rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                    >
                                      Revoke
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-[#E4E4E7] bg-white overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#E4E4E7]">
                      <h2 className="text-sm font-semibold text-[#18181B]">
                        Download Activity Log
                      </h2>
                    </div>
                    {overview.downloadLogs.length === 0 ? (
                      <div className="p-8 text-center text-sm text-[#71717A]">
                        No download attempts recorded yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#71717A]">
                            <tr>
                              <th className="px-4 py-3 font-medium">Timestamp</th>
                              <th className="px-4 py-3 font-medium">Outcome</th>
                              <th className="px-4 py-3 font-medium">Reference</th>
                              <th className="px-4 py-3 font-medium">Email</th>
                              <th className="px-4 py-3 font-medium">IP Address</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7]">
                            {overview.downloadLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-[#FAFAFA]">
                                <td className="px-4 py-3 font-mono text-[#71717A] tabular-nums">
                                  {new Date(log.created_at).toLocaleString()}
                                </td>
                                <td className="px-4 py-3 font-medium capitalize">
                                  {log.outcome.replace('_', ' ')}
                                </td>
                                <td className="px-4 py-3 font-mono">{log.reference || '—'}</td>
                                <td className="px-4 py-3">{log.email || '—'}</td>
                                <td className="px-4 py-3 font-mono text-[#71717A]">
                                  {log.ip_address || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'book' && (
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
                  {/* Book Information Management */}
                  <form
                    onSubmit={handleSaveBookInfo}
                    className="rounded-lg border border-[#E4E4E7] bg-white p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-4">
                      <div>
                        <h2 className="text-base font-semibold text-[#18181B]">
                          Book Information Management
                        </h2>
                        <p className="text-xs text-[#71717A]">
                          Selling price is locked at ₦7,500 NGN one-time payment.
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#18181B] tabular-nums">
                        ₦7,500 NGN
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">Title</label>
                        <input
                          type="text"
                          required
                          value={bookForm.title}
                          onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">Author</label>
                        <input
                          type="text"
                          required
                          value={bookForm.author}
                          onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52525B]">Subtitle</label>
                      <input
                        type="text"
                        required
                        value={bookForm.subtitle}
                        onChange={(e) => setBookForm({ ...bookForm, subtitle: e.target.value })}
                        className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">ISBN</label>
                        <input
                          type="text"
                          required
                          value={bookForm.isbn}
                          onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">
                          Page Count
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          required
                          value={bookForm.pageCount}
                          onChange={(e) =>
                            setBookForm({
                              ...bookForm,
                              pageCount: Number.parseInt(e.target.value, 10) || 54,
                            })
                          }
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 font-mono text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">
                          Link Expiry (Hours)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={720}
                          required
                          value={bookForm.downloadTtlHours}
                          onChange={(e) =>
                            setBookForm({
                              ...bookForm,
                              downloadTtlHours: Number.parseInt(e.target.value, 10) || 24,
                            })
                          }
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 font-mono text-sm tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">
                          Publisher
                        </label>
                        <input
                          type="text"
                          value={bookForm.publisher}
                          onChange={(e) => setBookForm({ ...bookForm, publisher: e.target.value })}
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B]">
                          Publication Date
                        </label>
                        <input
                          type="text"
                          value={bookForm.publicationDate}
                          onChange={(e) =>
                            setBookForm({ ...bookForm, publicationDate: e.target.value })
                          }
                          className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52525B]">
                        Book Description
                      </label>
                      <textarea
                        rows={5}
                        required
                        value={bookForm.description}
                        onChange={(e) =>
                          setBookForm({ ...bookForm, description: e.target.value })
                        }
                        className="mt-1 w-full rounded-md border border-[#D4D4D8] px-3 py-2 text-sm leading-relaxed"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingBook}
                      className="min-h-[42px] rounded-md bg-[#18181B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                    >
                      {savingBook ? 'Saving Changes...' : 'Save Book Information'}
                    </button>
                  </form>

                  {/* Ebook File Management */}
                  <div className="rounded-lg border border-[#E4E4E7] bg-white p-6 space-y-5">
                    <div>
                      <h2 className="text-base font-semibold text-[#18181B]">
                        Ebook File Management
                      </h2>
                      <p className="mt-1 text-xs text-[#71717A]">
                        Stored in private server storage and delivered strictly via verified
                        download tokens.
                      </p>
                    </div>

                    <div className="rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-4 space-y-2 text-xs">
                      <div>
                        <span className="text-[#71717A]">Active File:</span>
                        <p className="font-mono font-medium text-[#18181B] break-all mt-0.5">
                          {overview.book.activePdfFilename}
                        </p>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#71717A]">File Size:</span>
                        <span className="font-mono tabular-nums text-[#18181B]">
                          {(overview.book.activePdfSizeBytes / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                      <div>
                        <span className="text-[#71717A]">SHA-256 Checksum:</span>
                        <p className="font-mono text-[11px] text-[#52525B] break-all mt-0.5">
                          {overview.book.activePdfSha256}
                        </p>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#71717A]">Last Updated:</span>
                        <span className="font-mono text-[#52525B] tabular-nums">
                          {new Date(overview.book.activePdfUpdatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAdminDownloadPdf}
                      className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-md border border-[#D4D4D8] px-4 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Active PDF (Verify Copy)
                    </button>

                    <form onSubmit={handleUploadPdf} className="border-t border-[#E4E4E7] pt-4 space-y-3">
                      <label className="block text-xs font-medium text-[#18181B]">
                        Replace Active Ebook PDF
                      </label>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        onChange={(e) => setSelectedPdfFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-[#52525B] file:mr-3 file:rounded-md file:border file:border-[#D4D4D8] file:bg-[#FAFAFA] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#18181B] hover:file:bg-[#F4F4F5]"
                      />
                      <button
                        type="submit"
                        disabled={!selectedPdfFile || uploadingPdf}
                        className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-md bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D04E00] disabled:opacity-50 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingPdf ? 'Uploading PDF...' : 'Upload Replacement PDF'}
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {activeTab === 'emails' && (
                <div className="rounded-lg border border-[#E4E4E7] bg-white overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E4E4E7]">
                    <h2 className="text-sm font-semibold text-[#18181B]">
                      Confirmation &amp; Recovery Email Logs
                    </h2>
                  </div>
                  {overview.emailLogs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#71717A]">
                      No emails dispatched yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAFAFA] border-b border-[#E4E4E7] text-[#71717A]">
                          <tr>
                            <th className="px-4 py-3 font-medium">Timestamp</th>
                            <th className="px-4 py-3 font-medium">Recipient</th>
                            <th className="px-4 py-3 font-medium">Type</th>
                            <th className="px-4 py-3 font-medium">Reference</th>
                            <th className="px-4 py-3 font-medium">Delivery Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E4E7]">
                          {overview.emailLogs.map((em) => (
                            <tr key={em.id} className="hover:bg-[#FAFAFA]">
                              <td className="px-4 py-3 font-mono text-[#71717A] tabular-nums">
                                {new Date(em.created_at).toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-[#18181B]">{em.recipient}</td>
                              <td className="px-4 py-3 capitalize">
                                {em.email_type.replace('_', ' ')}
                              </td>
                              <td className="px-4 py-3 font-mono">{em.reference || '—'}</td>
                              <td className="px-4 py-3">
                                <span
                                  className={`font-medium ${
                                    em.status === 'sent'
                                      ? 'text-emerald-700'
                                      : em.status === 'failed'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {em.status}
                                </span>
                                {em.error_message && (
                                  <p className="text-[11px] text-[#71717A] mt-0.5">
                                    {em.error_message}
                                  </p>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

const StatusLabel: React.FC<{ status: 'pending' | 'success' | 'failed' }> = ({ status }) => {
  if (status === 'success') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Success
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
        <XCircle className="h-3.5 w-3.5" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
      <Clock className="h-3.5 w-3.5" />
      Pending
    </span>
  );
};
