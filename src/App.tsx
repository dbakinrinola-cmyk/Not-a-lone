import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileDown, ShieldCheck, BookOpen } from 'lucide-react';
import bookCoverImg from './assets/images/book-cover.png';
import { TopBar } from './components/TopBar';
import { PaymentSuccessView } from './components/PaymentSuccessView';
import { DownloadAuthView } from './components/DownloadAuthView';
import { RecoverPurchaseView } from './components/RecoverPurchaseView';
import { AdminDashboard } from './components/AdminDashboard';
import { downloadPdfFromApi } from './utils/downloadPdf';
import type { BookPublicInfo } from './types';

const AUTHOR_PORTRAIT_PATH =
  '/assets/aistudio/file_000000008ef481f4bd5d7325218d4c19_daef19ad.png';

const FALLBACK_BOOK: BookPublicInfo = {
  title: 'NOT ALONE',
  subtitle: 'Dealing with loneliness. Overcoming depression.',
  author: 'Adebayo Akinrinola',
  isbn: '978-3-7487-6964-4',
  publisher: 'BookRix GmbH & Co. KG',
  publicationDate: 'December 27th, 2020',
  pageCount: 54,
  priceNgn: 0,
  isFree: true,
  currency: 'NGN',
  description:
    'It is not the will of God for anyone to live in depression. God has provided a way out of depression through His word and the Holy Spirit. In these troubled times, it is important to learn how to deal with depression and loneliness in God’s own way.\n\nAcross twelve candid, scripture-grounded chapters, Adebayo Akinrinola examines loneliness in a hyper-connected world, emotional imprisonment, navigating single life and grief, drawing strength from the Joy of the Lord and the Holy Spirit, the healing power of sincere human connection, and knowing when to seek wise professional help.',
  downloadTtlHours: 24,
  fileSizeBytes: 0,
  chapters: [
    { number: 1, title: 'Loneliness', page: 1 },
    { number: 2, title: 'In the Midst of a Crowd', page: 5 },
    { number: 3, title: 'Joseph, a Slave in a Strange Land', page: 9 },
    { number: 4, title: 'Emotional Imprisonment', page: 14 },
    { number: 5, title: 'Dealing With Single Life', page: 18 },
    { number: 6, title: 'The Holy Spirit', page: 22 },
    { number: 7, title: 'Depression', page: 25 },
    { number: 8, title: 'The Joy of the Lord', page: 32 },
    { number: 9, title: 'Power of a Hug', page: 35 },
    { number: 10, title: 'Dealing With a Loss', page: 38 },
    { number: 11, title: 'Seek Professional Help', page: 41 },
    { number: 12, title: "God Won't Let You Give Up", page: 43 },
  ],
  paystackConfigured: true,
  smtpConfigured: false,
};

function parseRoute() {
  const path = window.location.pathname;
  const search = new URLSearchParams(window.location.search);
  const reference = search.get('reference') || search.get('trxref');
  return { path, reference };
}

export default function App() {
  const [route, setRoute] = useState(parseRoute);
  const [book, setBook] = useState<BookPublicInfo>(FALLBACK_BOOK);
  const [downloading, setDownloading] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadBook = useCallback(() => {
    fetch('/api/book')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BookPublicInfo | null) => {
        if (data?.title) {
          setBook(data);
        }
      })
      .catch(() => {
        // retain fallback metadata
      });
  }, []);

  useEffect(() => {
    loadBook();
  }, [loadBook]);

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setRoute(parseRoute());
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleDownloadPdf = useCallback(async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadPdfFromApi(
        '/api/ebook/Not_Alone_-_Adebayo_Akinrinola.pdf',
        'Not_Alone_-_Adebayo_Akinrinola.pdf'
      );
      setDownloadStarted(true);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to download PDF right now.'
      );
    } finally {
      setDownloading(false);
    }
  }, [downloading]);

  // Admin workspace route
  if (route.path === '/admin' || route.path.startsWith('/admin/')) {
    return <AdminDashboard onReturnHome={() => navigate('/')} onBookUpdated={loadBook} />;
  }

  const downloadMatch = route.path.match(/^\/download\/([a-f0-9]+)$/i);
  const isRecover = route.path === '/recover';
  const isStorefront = !route.reference && !downloadMatch && !isRecover;

  const paragraphs = book.description
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#171717]">
      <TopBar
        onNavigate={navigate}
        onDownloadClick={handleDownloadPdf}
        downloading={downloading}
        isStorefront={isStorefront}
      />

      <main className="flex-1">
        {route.reference ? (
          <PaymentSuccessView
            reference={route.reference}
            onReturnHome={() => navigate('/')}
            onRecover={() => navigate('/recover')}
          />
        ) : downloadMatch ? (
          <DownloadAuthView
            token={downloadMatch[1]}
            onRecover={() => navigate('/recover')}
            onReturnHome={() => navigate('/')}
          />
        ) : isRecover ? (
          <RecoverPurchaseView onReturnHome={() => navigate('/')} />
        ) : (
          <>
            {/* Section 1: Storefront Hero & Free Download Module */}
            <section
              id="the-book"
              className="mx-auto max-w-6xl px-6 py-12 sm:py-20"
            >
              <div className="grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-10 lg:gap-16 items-stretch">
                {/* Book Cover Stage */}
                <div className="flex items-center justify-center rounded-xl border border-[#E7E5E0] bg-[#F3F1EC] p-8 sm:p-12">
                  <div className="relative w-full max-w-[300px] aspect-[1654/2339] shadow-[0_24px_48px_-14px_rgba(23,23,23,0.28)] rounded-[2px] overflow-hidden border border-[#E5E3DD] bg-white">
                    <img
                      src={bookCoverImg}
                      alt={`${book.title} by ${book.author} — official book cover`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                {/* Contiguous Free Download Module */}
                <div className="flex flex-col justify-center">
                  <p className="text-xs font-medium text-[#737373]">
                    {book.author}
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span className="font-mono">ISBN {book.isbn}</span>
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span className="tabular-nums">{book.pageCount} Pages</span>
                  </p>

                  <h1 className="mt-3 font-display text-5xl sm:text-6xl font-semibold tracking-tight text-[#171717] text-balance">
                    {book.title}
                  </h1>
                  <p className="mt-2 font-display text-2xl sm:text-3xl italic text-[#525252] text-balance">
                    {book.subtitle}
                  </p>

                  <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-[#404040] max-w-[62ch]">
                    {paragraphs.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>

                  {/* Contiguous Free Download Action */}
                  <div className="mt-8 rounded-xl border border-[#E7E5E0] bg-white p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-[#737373]">
                          Complete Digital Edition (PDF Download)
                        </p>
                        <div className="mt-1 flex items-baseline gap-2.5">
                          <span className="text-3xl font-bold tracking-tight text-[#171717]">
                            Free
                          </span>
                          <span className="text-xs font-medium text-[#737373]">
                            Instant PDF download · No sign-up required
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={downloading}
                        onClick={handleDownloadPdf}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-md bg-[#E85D04] px-7 py-3 text-sm font-semibold tracking-wide text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#171717]"
                      >
                        <FileDown className="h-4 w-4" />
                        {downloading ? 'DOWNLOADING PDF...' : 'DOWNLOAD YOUR BOOK'}
                      </button>
                    </div>

                    {downloadError && (
                      <div className="mt-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                        <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                        <span>{downloadError}</span>
                      </div>
                    )}

                    {downloadStarted && !downloadError && (
                      <div className="mt-4 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span>
                          Saved <strong>Not_Alone_-_Adebayo_Akinrinola.pdf</strong> ({book.pageCount}-page PDF).
                        </span>
                      </div>
                    )}

                    <div className="mt-5 pt-4 border-t border-[#EFECE6] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#525252]">
                      <div className="flex items-center gap-2">
                        <FileDown className="h-4 w-4 text-[#E85D04] shrink-0" />
                        <span>Direct {book.pageCount}-page PDF download</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#E85D04] shrink-0" />
                        <span>Free — no payment required</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-[#E85D04] shrink-0" />
                        <span>Save &amp; read offline anywhere</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Table of Contents & Book Dedications */}
            <section
              id="chapters"
              className="border-t border-[#E7E5E0] bg-white py-16 sm:py-20"
            >
              <div className="mx-auto max-w-6xl px-6">
                <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-12">
                  <div>
                    <p className="text-xs font-semibold tracking-wider uppercase text-[#E85D04]">
                      Contents
                    </p>
                    <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#171717]">
                      Twelve chapters of hope &amp; renewal
                    </h2>
                    <p className="mt-4 text-sm leading-relaxed text-[#525252]">
                      “I want you to know your reality is in the word of God. According to the word
                      of God, you are not alone. You will overcome this phase of life.”
                    </p>
                    <p className="mt-2 text-xs text-[#737373]">
                      From the Dedication · Published {book.publicationDate}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-1">
                    {book.chapters.map((chapter) => (
                      <div
                        key={chapter.number}
                        className="flex items-baseline justify-between gap-4 border-b border-[#EFECE6] py-3.5"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-xs text-[#E85D04] mr-2.5 tabular-nums">
                            {String(chapter.number).padStart(2, '0')}
                          </span>
                          <span className="text-sm font-medium text-[#171717]">
                            {chapter.title}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-[#737373] shrink-0 tabular-nums">
                          p. {chapter.page}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 3: About the Author */}
            <section
              id="author"
              className="border-t border-[#E7E5E0] bg-[#FAFAF8] py-16 sm:py-20"
            >
              <div className="mx-auto max-w-6xl px-6">
                <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-10 items-center">
                  <div className="overflow-hidden rounded-lg border border-[#E7E5E0] bg-white aspect-[3/4] max-w-[260px]">
                    <img
                      src={AUTHOR_PORTRAIT_PATH}
                      alt={book.author}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-top"
                    />
                  </div>

                  <div className="max-w-2xl">
                    <p className="text-xs font-semibold tracking-wider uppercase text-[#E85D04]">
                      About the Author
                    </p>
                    <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#171717]">
                      {book.author}
                    </h2>
                    <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-[#404040]">
                      <p>
                        Adebayo Akinrinola is a teacher of the word of God and the Founder of the
                        Global Worship Center, a ministry committed to raising true worshippers and
                        preparing a people for the coming of Jesus.
                      </p>
                      <p>
                        He is also an Inspirational Speaker and a Life Coach who specializes in
                        providing insights, guidance, and practical tools to renew the mind and
                        overcome emotional isolation.
                      </p>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        disabled={downloading}
                        onClick={handleDownloadPdf}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#E85D04] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <FileDown className="h-4 w-4" />
                        {downloading ? 'DOWNLOADING PDF...' : 'DOWNLOAD YOUR BOOK — FREE'}
                      </button>
                      <span className="text-xs text-[#737373]">
                        Instant PDF Download · ISBN {book.isbn}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-[#E7E5E0] bg-white">
        <div className="mx-auto max-w-6xl px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#737373]">
          <div>
            <span className="font-semibold text-[#171717]">{book.title}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{book.author}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span className="font-mono">ISBN {book.isbn}</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="hover:text-[#171717] transition-colors cursor-pointer"
            >
              Free PDF Download
            </button>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
              className="hover:text-[#171717] transition-colors"
            >
              Admin
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
