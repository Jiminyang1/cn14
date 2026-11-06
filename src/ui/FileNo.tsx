import { useEffect, useRef, useState } from 'react';

/** 点一下复制，按钮上换成「已复制」一会儿 */
export function useCopy(ms = 1200) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), ms);
    }, () => {});
  };
  return [done, copy] as const;
}

// 档案号：点一下复制（抄给别人，就能出生成同一个婴儿）。「已复制」叠在号码上面，按钮不变宽
export function FileNo({ no }: { no: string }) {
  const [done, copy] = useCopy();
  return (
    <button type="button" className={'fileno mono' + (done ? ' done' : '')} aria-label={`档案号 ${no}，点一下复制`} onClick={() => copy(no)}>
      <span>{no}</span>{done && <i aria-live="polite">已复制</i>}
    </button>
  );
}
