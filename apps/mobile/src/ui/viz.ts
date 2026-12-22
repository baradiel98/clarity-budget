/** Phase 29: the charts' colours, the same as the website's (`--viz-*`, `--ring-*` in daybreak.css; test/phase29.test.tsx compares them). */
export const VIZ = {
  light: { now: '#2559DB', was: '#73809F', ring: ['#2559DB', '#0B8378', '#D6483A', '#1C86C7', '#1E3470', '#B23A78'], rest: '#6F7690' },
  dark: { now: '#7FA8FF', was: '#93A0C4', ring: ['#7FA8FF', '#3FD0BD', '#FF9C8C', '#A9DBFF', '#D3D9F2', '#F5A3CF'], rest: '#8C93AD' },
} as const;
