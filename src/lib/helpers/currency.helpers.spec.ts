import { resolveLineTax, roundDecimal } from './currency.helpers';

/**
 * The server rounds money with PHP's `round($x, 2)`: half away from zero, on the DECIMAL value (PHP pre-rounds to
 * 15 significant digits, so 7.50 × 17% = 1.275 rounds to 1.28 even though the float is 1.27499999999999991…).
 * `roundDecimal` must give the same answer, or the till shows one total and the invoice books another.
 *
 * Expected values below are what `php -r 'var_export(round($x, 2));'` prints on the API's PHP (8.3).
 */
describe('roundDecimal', () => {
  it('rounds a half-paisa up like the server: 7.50 × 17% = 1.275 → 1.28', () => {
    expect(roundDecimal(7.5 * 17 / 100)).toBe(1.28);
  });

  it('matches PHP round() on values whose float sits just under the half', () => {
    expect(roundDecimal(1.005)).toBe(1.01);
    expect(roundDecimal(2.675)).toBe(2.68);
    expect(roundDecimal(1.015)).toBe(1.02);
    expect(roundDecimal(8.775)).toBe(8.78);
    expect(roundDecimal(0.125 * 3)).toBe(0.38);
  });

  it('rounds a negative half away from zero, like PHP', () => {
    expect(roundDecimal(-1.275)).toBe(-1.28);
    expect(roundDecimal(-0.125)).toBe(-0.13);
  });

  it('leaves values that are not on a half alone', () => {
    expect(roundDecimal(1.274)).toBe(1.27);
    expect(roundDecimal(1.276)).toBe(1.28);
    expect(roundDecimal(4.99 * 5)).toBe(24.95);
    expect(roundDecimal(0.1 + 0.2)).toBe(0.3);
    expect(roundDecimal(12)).toBe(12);
  });

  it('never returns negative zero', () => {
    expect(Object.is(roundDecimal(-0.001), 0)).toBeTrue();
  });

  it('honours precision, strings and empty input', () => {
    expect(roundDecimal(1.23455, 4)).toBe(1.2346);
    expect(roundDecimal('1.275')).toBe(1.28);
    expect(roundDecimal(null)).toBe(0);
    expect(roundDecimal(undefined)).toBe(0);
    expect(roundDecimal('')).toBe(0);
    expect(roundDecimal('abc')).toBe(0);
  });
});

describe('resolveLineTax rounds each line like the server (ResolveLineTaxTask)', () => {
  it('7.50 at 17% exclusive: tax 1.28, total 8.78 (QA: till said 8.77, invoice 8.78)', () => {
    const { net, tax } = resolveLineTax(17, 7.5, 1, 0, false);
    expect(net).toBe(7.5);
    expect(tax).toBe(1.28);
    expect(roundDecimal(net + tax)).toBe(8.78);
  });

  it('a line that is not on a half: 10.00 at 17% → tax 1.70, total 11.70', () => {
    const { net, tax } = resolveLineTax(17, 10, 1, 0, false);
    expect(net).toBe(10);
    expect(tax).toBe(1.7);
    expect(roundDecimal(net + tax)).toBe(11.7);
  });

  it('a multi-line cart: each line rounded, then summed (server order), not one tax on the document', () => {
    // Same order as the server: ResolveLineTaxTask rounds each line, the order sums the rounded lines.
    // Per-document would be 50.00 × 17% = 8.50; per-line is 1.28 + 3.83 + 3.40 = 8.51.
    const lines = [
      resolveLineTax(17, 7.5, 1, 0, false), // 1.275 → 1.28
      resolveLineTax(17, 7.5, 3, 0, false), // 3.825 → 3.83
      resolveLineTax(17, 10, 2, 0, false), //  3.40
    ];
    expect(lines.map((l) => l.tax)).toEqual([1.28, 3.83, 3.4]);
    const net = roundDecimal(lines.reduce((s, l) => s + l.net, 0));
    const tax = roundDecimal(lines.reduce((s, l) => s + l.tax, 0));
    expect(net).toBe(50);
    expect(tax).toBe(8.51);
    expect(roundDecimal(net + tax)).toBe(58.51);
  });
});
