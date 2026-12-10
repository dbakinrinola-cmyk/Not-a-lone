import React from 'react';

interface TopBarProps {
  onNavigate: (path: string) => void;
  onBuyClick: () => void;
  priceNgn: number;
  isStorefront: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  onNavigate,
  onBuyClick,
  priceNgn,
  isStorefront,
}) => {
  const scrollOrNavigate = (hash: string) => {
    if (!isStorefront) {
      onNavigate('/');
      setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E7E5E0] bg-[#FAFAF8]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="font-display text-2xl font-bold tracking-tight text-[#171717] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E85D04]"
        >
          NOT ALONE
        </a>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525252]"
        >
          <button
            type="button"
            onClick={() => scrollOrNavigate('the-book')}
            className="hover:text-[#171717] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            The Book
          </button>
          <button
            type="button"
            onClick={() => scrollOrNavigate('chapters')}
            className="hover:text-[#171717] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Chapters
          </button>
          <button
            type="button"
            onClick={() => scrollOrNavigate('author')}
            className="hover:text-[#171717] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Author
          </button>
          <a
            href="/recover"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/recover');
            }}
            className="hover:text-[#171717] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Recover Purchase
          </a>
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onBuyClick}
            className="inline-flex min-h-[40px] items-center justify-center rounded-md bg-[#E85D04] px-4 py-2 text-xs font-semibold tracking-wide text-white hover:bg-[#D04E00] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#171717]"
          >
            BUY NOW – ₦{priceNgn.toLocaleString('en-NG')}
          </button>
        </div>
      </div>
    </header>
  );
};
