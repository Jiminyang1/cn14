// 开发用：/?hd 一页看完高清的「家」：大城市、县城、农村 × 四季，加上过年、中秋、结婚、留守、刚搬家这些情形。可以切一天里的时刻。
import { useState } from 'react';
import { HDCanvas } from './Photo';
import type { Daytime } from './pixel/hd';
import type { Resident, View } from './pixel/world';

const SEASONS = [['spring', 4], ['summer', 7], ['autumn', 10], ['winter', 12]] as const;
const fam = (me: number): Resident[] => [{ role: 'partner', sex: 'F', age: me - 2 }, { role: 'me', sex: 'M', age: me }, { role: 'kid', sex: 'F', age: 6, job: 'student' }];
const kidFam = (me: number): Resident[] => [{ role: 'grandma', sex: 'F', age: 64 }, { role: 'dad', sex: 'M', age: me + 28 }, { role: 'mom', sex: 'F', age: me + 26 }, { role: 'me', sex: 'F', age: me }];
const view = (o: Partial<View>): View => ({ home: 'flat', big: true, season: 'summer', month: 7, festival: null, people: fam(34), away: false, props: {}, seed: 7, ...o });
const CASES: [string, View][] = [
  ...SEASONS.map(([season, month]) => [`大城市 · ${season}`, view({ season, month })] as [string, View]),
  ...SEASONS.map(([season, month]) => [`县城 · ${season}`, view({ home: 'town', big: false, season, month, seed: 21 })] as [string, View]),
  ...SEASONS.map(([season, month], i) => [`农村 · ${season}${i % 2 ? ' · 老砖房' : ' · 小楼'}`, view({ home: 'yard', big: false, season, month, people: kidFam(9), seed: i % 2 ? 4 : 2 })] as [string, View]),
  ['农村 · 过年', view({ home: 'yard', big: false, season: 'winter', month: 1, festival: 'spring', people: kidFam(9), seed: 2 })],
  ['农村 · 留守（爸妈在外地，奶奶视频）', view({ home: 'yard', big: false, season: 'summer', month: 7, people: [{ role: 'grandma', sex: 'F', age: 66 }, { role: 'me', sex: 'M', age: 7 }], away: true, awayWho: ['dad', 'mom'], seed: 4 })],
  ['农村 · 结婚', view({ home: 'yard', big: false, season: 'autumn', month: 10, people: [{ role: 'partner', sex: 'F', age: 26 }, { role: 'me', sex: 'M', age: 27 }], props: { wedding: true }, seed: 4 })],
  ['农村 · 要拆迁', view({ home: 'yard', big: false, season: 'spring', month: 4, props: { demolish: true }, seed: 2 })],
  ['大城市 · 过年', view({ season: 'winter', month: 2, festival: 'spring' })],
  ['县城 · 中秋', view({ home: 'town', big: false, season: 'autumn', month: 9, festival: 'midautumn', seed: 21 })],
  ['大城市 · 刚搬家', view({ season: 'spring', month: 3, props: { boxes: true }, people: [{ role: 'me', sex: 'F', age: 24 }], seed: 11 })],
];

export function HDGallery() {
  const [mode, setMode] = useState<Daytime>('day');
  return (
    <div className="wrap pix-gallery">
      <h2>高清的家 <span className="small muted">开发用预览 · 240×135</span></h2>
      <div className="seg sm">
        {([['cycle', '循环'], ['day', '白天'], ['dusk', '黄昏'], ['night', '夜里']] as const).map(([k, n]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{n}</button>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16, marginTop: 16 }}>
        {CASES.map(([n, v]) => (
          <section key={n}>
            <h4 style={{ margin: '0 0 6px' }}>{n}</h4>
            <figure className="pix-photo pix-live hd" style={{ width: 360, margin: 0 }}><HDCanvas v={v} mode={mode} label={n} /></figure>
          </section>
        ))}
      </div>
    </div>
  );
}
