/**
 * The list row a new line was added from ("Add several…"), kept beside the line instead of on it, so it can never
 * reach a request body. The line's own component takes it once and picks it in its box, as the user would.
 */
const picked = new WeakMap<object, any>();

export function rememberPick(line: object, row: any): void {
  picked.set(line, row);
}

export function pickOf(line: any): any {
  return line && typeof line === 'object' ? picked.get(line) : undefined;
}
