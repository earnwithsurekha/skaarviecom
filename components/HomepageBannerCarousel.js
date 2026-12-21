'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';

const AUTOPLAY_DELAY = 5500;
const SWIPE_THRESHOLD = 45;

const getBannerHref = (banner) => {
  if (banner.link_url) return banner.link_url;
  if (banner.link_type === 'product' && banner.link_id) return `/products/${banner.link_id}`;
  if (banner.link_type === 'category' && banner.link_id) return `/?category=${banner.link_id}`;
  return null;
};

const trackBannerEvent = (bannerId, event) => {
  fetch('/api/public/banners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bannerId, event }),
    keepalive: true,
  }).then(response => {
    if (!response.ok) console.error('Banner tracking failed:', response.status);
  }).catch(error => console.error('Banner tracking failed:', error));
};

export default function HomepageBannerCarousel({ banners }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [failedImages, setFailedImages] = useState(() => new Set());
  const viewedBanners = useRef(new Set());
  const touchStartX = useRef(null);

  const bannerCount = banners.length;
  const activeBanner = banners[activeIndex];

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    if (activeIndex >= bannerCount) {
      setActiveIndex(0);
    }
  }, [activeIndex, bannerCount]);

  useEffect(() => {
    if (!activeBanner || viewedBanners.current.has(activeBanner.id)) return;

    viewedBanners.current.add(activeBanner.id);
    trackBannerEvent(activeBanner.id, 'view');
  }, [activeBanner]);

  useEffect(() => {
    if (bannerCount < 2 || isPaused || reducedMotion) return undefined;

    const timer = window.setInterval(() => {
      setActiveIndex(current => (current + 1) % bannerCount);
    }, AUTOPLAY_DELAY);

    return () => window.clearInterval(timer);
  }, [bannerCount, isPaused, reducedMotion]);

  if (!activeBanner) return null;

  const showPrevious = () => {
    setActiveIndex(current => (current - 1 + bannerCount) % bannerCount);
  };

  const showNext = () => {
    setActiveIndex(current => (current + 1) % bannerCount);
  };

  const handleTouchEnd = (event) => {
    if (touchStartX.current === null || bannerCount < 2) return;

    const distance = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(distance) < SWIPE_THRESHOLD) return;
    if (distance > 0) showPrevious();
    else showNext();
  };

  const handleBannerClick = () => {
    trackBannerEvent(activeBanner.id, 'click');
  };

  const bannerImage = failedImages.has(activeBanner.id) ? null : activeBanner.image_url;
  const isSplitLayout = activeBanner.display_layout === 'split';
  const href = getBannerHref(activeBanner);
  const bannerTitle = activeBanner.title || 'View promotion';
  const bannerAriaLabel = activeBanner.description
    ? `${bannerTitle}: ${activeBanner.description}`
    : bannerTitle;
  const slideImage = bannerImage ? (
    <picture className="block h-full w-full">
      {activeBanner.mobile_image_url && <source media="(max-width: 639px)" srcSet={activeBanner.mobile_image_url} />}
      <img
        key={activeBanner.id}
        src={bannerImage}
        alt={isSplitLayout ? '' : activeBanner.title || 'Marketplace promotion'}
        className={`block h-full w-full animate-fade-in ${isSplitLayout ? 'object-contain' : 'object-fill'}`}
        onError={() => {
          console.error('Unable to load banner image:', activeBanner.id);
          setFailedImages(current => new Set(current).add(activeBanner.id));
        }}
      />
    </picture>
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-[#5422A6] text-white">
      <div className="px-12 text-center">
        <ImageOff className="mx-auto h-8 w-8 text-white/70" />
        <p className="mt-3 text-lg font-bold sm:text-2xl">{activeBanner.title}</p>
        {activeBanner.description && <p className="mt-1 text-sm text-purple-100">{activeBanner.description}</p>}
      </div>
    </div>
  );
  const slideContent = isSplitLayout ? (
    <div className="relative flex h-full w-full items-center overflow-hidden bg-gradient-to-br from-[#170a35] via-[#3b176e] to-[#7c42ad]">
      <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-28 h-64 w-64 rounded-full border border-[#fdb876]/30 sm:h-96 sm:w-96" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/4 h-48 w-48 rounded-full bg-[#ff8c43]/10 blur-2xl sm:h-72 sm:w-72" />
      <div className="relative z-10 w-[55%] shrink-0 py-5 pl-10 pr-2 sm:w-[46%] sm:pl-16 sm:pr-6 lg:pl-24">
        <p className="inline-flex items-center gap-2 rounded-full border border-[#eab484]/40 bg-white/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[#ffce9d] sm:px-3 sm:text-xs">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#ff9852]" />
          Skaarvi Shop
        </p>
        <h2 className="mt-3 text-xl font-bold leading-tight text-white sm:mt-4 sm:text-4xl lg:text-5xl">{activeBanner.title}</h2>
        {activeBanner.description && <p className="mt-2 text-xs text-[#eee0ff] sm:text-base">{activeBanner.description}</p>}
        <span className="mt-3 inline-flex items-center gap-1 rounded-xl bg-[#ff9148] px-3 py-2 text-[11px] font-bold text-[#28104f] sm:mt-6 sm:gap-2 sm:px-5 sm:py-3 sm:text-sm">
          {activeBanner.cta_text}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div className="relative z-10 h-full min-w-0 flex-1">{slideImage}</div>
    </div>
  ) : slideImage;

  return (
    <section
      aria-label="Marketplace offers"
      aria-roledescription="carousel"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onTouchStart={event => { touchStartX.current = event.touches[0].clientX; }}
      onTouchEnd={handleTouchEnd}
      className="relative -mx-4 -mt-4 mb-7 overflow-hidden bg-slate-100 shadow-card dark:bg-slate-800 sm:mx-0 sm:rounded-3xl lg:mt-0"
    >
      <div className="relative h-[270px] w-full sm:aspect-[7/2] sm:h-auto sm:min-h-[320px]">
        {href ? (
          <a
            href={href}
            target={activeBanner.target === '_blank' ? '_blank' : '_self'}
            rel={activeBanner.target === '_blank' ? 'noopener noreferrer' : undefined}
            onClick={handleBannerClick}
            aria-label={bannerAriaLabel}
            className="block h-full w-full"
          >
            {slideContent}
          </a>
        ) : (
          <div className="h-full w-full">{slideContent}</div>
        )}

        {bannerCount > 1 && (
          <>
            <button
              type="button"
              onClick={showPrevious}
              aria-label="Previous banner"
              title="Previous banner"
              className="absolute left-0 top-1/2 z-20 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 text-[#5422A6] transition-opacity hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5422A6] sm:left-3"
            >
              <ChevronLeft className="h-8 w-8" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={showNext}
              aria-label="Next banner"
              title="Next banner"
              className="absolute right-0 top-1/2 z-20 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 text-[#5422A6] transition-opacity hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5422A6] sm:right-3"
            >
              <ChevronRight className="h-8 w-8" strokeWidth={2.5} />
            </button>
          </>
        )}
      </div>

      {bannerCount > 1 && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/50 bg-slate-950/55 p-1.5">
          {banners.map((banner, index) => (
            <button
              key={banner.id}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={`Show banner ${index + 1}: ${banner.title}`}
              aria-current={index === activeIndex ? 'true' : undefined}
              className={`h-1.5 rounded-full transition-[width,background-color] ${
                index === activeIndex ? 'w-7 bg-white' : 'w-2.5 bg-white/55 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        Banner {activeIndex + 1} of {bannerCount}: {activeBanner.title}
      </p>
    </section>
  );
}