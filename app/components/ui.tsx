'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { metaOf, siteOf } from '@/lib/insights';
import type { SummaryRecord } from '@/lib/types';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  library: 'M5 4v16M9 4v16M14 5l4.5 14.5',
  folder: 'M3 7h6l2 2h10v10H3z',
  compare: 'M5 4h5v16H5zM14 4h5v16h-5z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  wire: 'M5 5a14 14 0 0114 14M5 11a8 8 0 018 8M6 18.5h.01',
  page: 'M4 4h16v16H4zM8 8h8M8 12h3M13 12h3M8 16h3M13 16h3',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6M7 14v6',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  star: 'M12 4l2.4 5 5.6.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.6-.8z',
  check: 'M5 13l4 4L19 7',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM5 20c1-5 13-5 14 0',
};

export function Icon({ name, size = 18, filled }: { name: keyof typeof PATHS; size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The masthead wordmark. */
export const Logo = ({ small }: { small?: boolean }) => (
  <Link href="/" className={`logo ${small ? 'logo-small' : 'logo-big'}`} aria-label="Blog Summarizer home">
    Blog Summarizer<b>.</b>
  </Link>
);

/** Today's date, filled in after load so server and browser never disagree. */
export function Today() {
  const [date, setDate] = useState('');
  useEffect(() => setDate(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), []);
  return <span className="truncate">{date}</span>;
}

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({ children, className = '', delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && (setSeen(true), observer.disconnect()),
      { rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${seen ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(value);
    let frame = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString()}</>;
}

export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export const Loading = () => (
  <div className="skeleton" aria-label="Loading">
    <span /><span /><span />
  </div>
);

export function ItemRow({ item, select }: { item: SummaryRecord; select?: React.ReactNode }) {
  const meta = metaOf(item);
  return (
    <li className="row">
      {select}
      <Link href={`/app/item/${item.id}`} className="row-main">
        <span dir="auto" className="row-title">{item.title}</span>
        <span className="row-sub">
          <span>{siteOf(item)}</span>
          <span>{day(item.createdAt)}</span>
          <span>{item.wordCount.toLocaleString()} words</span>
          {item.sourceLanguage === 'ur' && <span>Urdu</span>}
          {meta.tags.map((t) => <span key={t} className="tag">{t}</span>)}
        </span>
      </Link>
      <span className="row-flags">
        {meta.starred && <span className="text-accent" title="Starred"><Icon name="star" size={15} filled /></span>}
        {meta.read && <span className="text-muted" title="Read"><Icon name="check" size={15} /></span>}
      </span>
    </li>
  );
}
