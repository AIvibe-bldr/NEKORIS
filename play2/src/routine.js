// 人の生活。どこで・どちらを向いて・何をしているか。
// hands は手の置き方（arms.js）、at はその高さ y と体からの距離 z。
// att は「まわりへの注意」。小さいほど夢中で、ネコに気づきにくい。
const P = Math.PI;
export const STATIONS = {
  cook:    { x: 3.8,  z: -5.93, yaw: P,      icon: '🍳', pose: 'work',  att: .45, dur: 11, hands: 'stir', at: { y: .9, z: .56 } },
  sink:    { x: 6.45, z: -5.93, yaw: P,      icon: '🧽', pose: 'work',  att: .45, dur: 9, hands: 'wash', at: { y: .93, z: .42 } },
  feed:    { x: 9.12, z: -1.7, yaw: .82,  icon: '🥣', pose: 'crouch', att: .5, dur: 5, hands: 'bag' },
  tea:     { x: 2.25, z: -2.62, yaw: 0,      icon: '☕', pose: 'hold',  att: .7,  dur: 11, seat: [2.8, -2.02], hands: 'mug', at: { y: .75, z: .1 } },
  tv:      { x: -6.45, z: -2.76, yaw: P,     icon: '📺', pose: 'sit',   att: .3,  dur: 15, seat: [-6.45, -2.47], hands: 'knees' },
  phone:   { x: 1.25, z: 2.0,   yaw: 0,      icon: '📱', pose: 'phone', att: .35, dur: 11, hands: 'phone' },
  closet:  { x: -4.18, z: 6.05,  yaw: 0,      icon: '👕', pose: 'work',  att: .5,  dur: 8, hands: 'reach', at: { y: 1.08, z: .33 } },
  laundry: { x: 8.86, z: 5.3,   yaw: P / 2,  icon: '🧺', pose: 'work',  att: .45, dur: 10, hands: 'counter', at: { y: .9, z: .41 } },
  pc:      { x: .72,  z: 5.92,  yaw: 0,      icon: '💻', pose: 'type',  att: .3,  dur: 14, seat: [1.3, 6.26], hands: 'keys', at: { y: .775, z: .16 } },
  bed:     { x: -8.7, z: 3.76,  yaw: P,      icon: '📖', pose: 'hold',  att: .4,  dur: 13, seat: [-8.7, 3.96], hands: 'book' },
  books:   { x: 4.16, z: 5.1,   yaw: P / 2,  icon: '📚', pose: 'hold',  att: .55, dur: 8, hands: 'book' },
  window:  { x: -3,   z: -6.5,  yaw: P,      icon: '🌿', pose: 'idle',  att: .8,  dur: 7 },
};
// 順番は決まっている。覚えれば、留守の部屋を狙える。
const DAYS = [
  ['cook', 'feed', 'tea', 'phone', 'tv', 'closet'],
  ['pc', 'laundry', 'sink', 'window', 'bed', 'phone'],
  ['books', 'closet', 'cook', 'tv', 'laundry', 'tea'],
];
/** 次の用事。ほかの人が使っている場所は飛ばす */
export function nextStation(p, people) {
  const day = DAYS[p.day % DAYS.length];
  for (let i = 0; i < day.length; i++) {
    const id = day[p.hour++ % day.length];
    if (!people.some(q => q !== p && q.station === id)) return id;
  }
  return 'window';
}
