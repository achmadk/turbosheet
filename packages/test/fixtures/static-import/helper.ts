export const answer = 42;

export interface MutableState {
  count: number;
}

export function increment(state: MutableState): void {
  state.count += 1;
}
