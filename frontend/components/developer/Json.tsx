'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

export function Json({ title, value }: { title: string; value: unknown }) {
  const [copied, setCopied] = useState(false);
  if (value === undefined || value === null || (typeof value === 'object' && !Object.keys(value).length)) return null;
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-xs font-semibold text-muted-foreground">{title}</h4>
        <button type="button" className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-accent" aria-label={`Copy ${title}`}
          onClick={() => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); })}>
          {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl border bg-muted/60 p-3 font-mono text-xs leading-relaxed">{text}</pre>
    </div>
  );
}
