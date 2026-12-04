import { expect, it } from 'vitest';
import { barOf, formatTime, sectionAt } from './songMap';

it('finds sections and formats bars and times', () => {
  const map = { bars: 8, sections: [{ name: 'a', start: 2, bars: 6 }] };
  expect(sectionAt(map, 1)).toBeUndefined();
  expect(sectionAt(map, 2)?.name).toBe('a');
  expect(barOf(2.9999999)).toBe(3);
  expect(barOf(2.9)).toBe(2);
  expect(formatTime(117.9)).toBe('1:57');
});
