// 人の生活。どこで・どちらを向いて・何をしているか。
// att は「まわりへの注意」。小さいほど夢中で、ネコに気づきにくい。
const P = Math.PI;
export const STATIONS = {
  cook:    { x: 4.0,  z: -5.93, yaw: P,      icon: '🍳', pose: 'work',  att: .45, dur: 11 },
  sink:    { x: 6.45, z: -5.93, yaw: P,      icon: '🧽', pose: 'work',  att: .45, dur: 9 },
  feed:    { x: 8.95, z: -1.78, yaw: .85,  icon: '🥣', pose: 'crouch', att: .5, dur: 5 },
  tea:     { x: 2.25, z: -2.62, yaw: 0,      icon: '☕', pose: 'hold',  att: .7,  dur: 11, seat: [2.8, -2.02] },
  tv:      { x: -6.45, z: -2.76, yaw: P,     icon: '📺', pose: 'sit',   att: .3,  dur: 15, seat: [-6.45, -2.47] },
  phone:   { x: 1.25, z: 2.0,   yaw: 0,      icon: '📞', pose: 'phone', att: .35, dur: 11 },
  closet:  { x: -4.5, z: 6.05,  yaw: 0,      icon: '👕', pose: 'work',  att: .5,  dur: 8 },
  laundry: { x: 8.86, z: 5.3,   yaw: P / 2,  icon: '🧺', pose: 'work',  att: .45, dur: 10 },
  pc:      { x: .72,  z: 5.92,  yaw: 0,      icon: '💻', pose: 'type',  att: .3,  dur: 14, seat: [1.3, 6.17] },
  bed:     { x: -8.7, z: 3.76,  yaw: P,      icon: '📖', pose: 'hold',  att: .4,  dur: 13, seat: [-8.7, 4.06] },
  books:   { x: 4.16, z: 5.1,   yaw: P / 2,  icon: '📚', pose: 'work',  att: .55, dur: 8 },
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
