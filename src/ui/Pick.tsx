// 选择框：代替系统自带的下拉框（各个系统长得不一样，也和档案的样子对不上）。
// 收起时是表单里的一格（选中的那一项和一个小三角），点开是和页头「更多」一样的卡片，一项一行，有几率的右边画成圆点（Odds.tsx）。
// 点外面、按 Esc 收起；选中的那一项左边一道印章红
import { useEffect, useRef, useState } from 'react';
import { Odds } from './Odds';

export type PickOpt = { k: string; label: string; p?: number };

export function Pick({ value, opts, onChange, disabled, label }: { value: string; opts: PickOpt[]; onChange: (k: string) => void; disabled?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', off, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', off, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  const cur = opts.find(o => o.k === value);
  return (
    <div className={'pick' + (open ? ' open' : '')} ref={box}>
      <button type="button" className="pick-b" aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled || !opts.length} onClick={() => setOpen(o => !o)}>
        <span className="pick-v">{cur ? cur.label : '—'}</span>
        <span className="pick-c" aria-hidden="true">▾</span>
      </button>
      {open && <div className="pick-m" role="listbox" aria-label={label}>
        {opts.map(o => (
          <button key={o.k} type="button" role="option" aria-selected={o.k === value} className={o.k === value ? 'on' : undefined}
            onClick={() => { onChange(o.k); setOpen(false); }}>
            <span>{o.label}</span>{o.p != null ? <Odds p={o.p} /> : <span />}
          </button>
        ))}
      </div>}
    </div>
  );
}
