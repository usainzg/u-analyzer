// A table with a Copy table button.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { copyTable } from '../../lib/sharing/copyTable';

/** A table of results that scrolls when it is too wide and can be copied into an article or spreadsheet. */
export function ResultTable({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(''), 2500);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () =>
    copyTable(host.current!.querySelector('table')!).then(
      () => setSaid('Copied'),
      () => setSaid('This browser refused to copy'),
    );
  return (
    <>
      <div className="scroll" ref={host}>
        {children}
      </div>
      <p className="copy">
        <span className="muted" role="status">
          {said}
        </span>
        <button
          className="quiet"
          onClick={() => void copy()}
          title="Paste it into an article, a document or a spreadsheet"
        >
          Copy table
        </button>
      </p>
    </>
  );
}
