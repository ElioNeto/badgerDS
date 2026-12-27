export const a = `color: ${'red'}`;
export const b = <svg {...{ ['fill']: 'red' }} />;
export const c = <svg title="x > y" fill="red" />;
export const d = <stop stopColor="red" />;
export const e = <p style={{ color: 'red' }}>t</p>;
export const f = css`color: red; background: ${'#fff'};`;
export const g = { 'stop-color': 'red', ['floodColor']: 'tomato' };
