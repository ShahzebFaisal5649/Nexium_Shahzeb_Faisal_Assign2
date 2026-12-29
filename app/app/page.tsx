'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import type { SummaryRecord } from '@/lib/types';
import Composer from '../components/Composer';
import { useLibrary } from '../components/library';
import Result from '../components/Result';
import { ItemRow } from '../components/ui';

const SentenceMap = dynamic(() => import('../components/three/SentenceMap'), { ssr: false, loading: () => <div className="h-[560px]" /> });

export default function NewSummary() {
  const { items } = useLibrary();
  const [record, setRecord] = useState<SummaryRecord | null>(null);
  const unread = items.filter((r) => !r.meta?.read && r.id !== record?.id).slice(0, 4);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Summarize an article</h1>
        <Link href="/app/wire" className="link">Or pick one from a blog you follow</Link>
      </div>
      <div className="card card-rule">
        <Composer onDone={setRecord} />
      </div>

      {record && (
        <div className="mt-8 space-y-8">
          <Result key={record.id} record={record} />
          <p>
            <Link href={`/app/item/${record.id}`} className="btn">Add tags, a collection or a note</Link>
          </p>
          {record.map && (
            <SentenceMap key={`map${record.id}`} title={record.title} map={record.map} label={record.engine === 'gemini' ? 'Ranked by the built-in scorer, not by Gemini' : 'Your article'} />
          )}
        </div>
      )}

      {unread.length > 0 && (
        <section className="mt-12">
          <div className="flex items-baseline justify-between border-b border-ink pb-2">
            <h2 className="h3">Still to read</h2>
            <Link href="/app/library" className="link">Whole library</Link>
          </div>
          <ul>
            {unread.map((item) => <ItemRow key={item.id} item={item} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
