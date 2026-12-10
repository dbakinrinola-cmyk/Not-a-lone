export interface ChapterItem {
  number: number;
  title: string;
  page: number;
}

export interface BookPublicInfo {
  title: string;
  subtitle: string;
  author: string;
  isbn: string;
  publisher: string;
  publicationDate: string;
  pageCount: number;
  priceNgn: number;
  isFree?: boolean;
  currency: string;
  description: string;
  downloadTtlHours: number;
  fileSizeBytes: number;
  chapters: ChapterItem[];
  paystackConfigured: boolean;
  smtpConfigured: boolean;
}

export interface VerifiedPurchaseResult {
  verified: boolean;
  alreadyProcessed?: boolean;
  payment: {
    reference: string;
    email: string;
    amountNgn: number;
    currency: string;
    status: string;
    paidAt: string | null;
    channel?: string | null;
  };
  book: {
    title: string;
    subtitle: string;
    author: string;
    isbn: string;
    pageCount: number;
  };
  download: {
    token: string;
    expiresAt: string;
    ttlHours: number;
  };
  emailStatus?: string;
}

export interface DownloadTokenInfo {
  valid: boolean;
  reason: 'ok' | 'expired' | 'revoked' | 'invalid' | 'unpaid';
  expiresAt?: string;
  downloadCount?: number;
  reference?: string;
  paidAt?: string | null;
  book?: {
    title: string;
    subtitle: string;
    author: string;
    isbn: string;
    pageCount: number;
    fileSizeBytes: number;
  };
}
