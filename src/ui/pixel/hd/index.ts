// 高清的「家」：城里（县城、地级市、大城市的楼）画江边，农村画院子。其他住处（城中村、宿舍、养老院、医院）还用旧画面。
import type { Home, View } from '../world';
import { Buf, lightAt, type Daytime } from './core';
import { drawCity } from './city';
import { drawRural } from './rural';

export { W as HD_W, H as HD_H, type Daytime } from './core';
/** 这种住处有没有高清画面 */
export const hasHD = (home: Home) => home === 'flat' || home === 'town' || home === 'yard';
/** 画一帧到缓冲里。t：秒（连续）；beat：旧画面的节拍（家里人的动作） */
export function drawHD(b: Buf, v: View, t: number, beat: number, mode: Daytime = 'cycle') {
  const L = lightAt(t, v.season, mode);
  if (v.home === 'yard') drawRural(b, v, L, t, beat); else drawCity(b, v, L, t, beat);
  return b;
}
export { Buf };
