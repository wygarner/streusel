// Spoken positions on a Keys clip's grid (#119).

/** "bar 2, beat 1, step 3" for a step counted from bar 1 of `stepsPerBar`-step bars. */
export function stepLabel(step: number, stepsPerBar: number): string {
  const perBeat = stepsPerBar / 4;
  const bar = Math.floor(step / stepsPerBar) + 1;
  const inBar = step - (bar - 1) * stepsPerBar;
  const beat = Math.floor(inBar / perBeat) + 1;
  const sub = Math.floor(inBar - (beat - 1) * perBeat) + 1;
  return perBeat > 1 ? `bar ${bar}, beat ${beat}, step ${sub}` : `bar ${bar}, beat ${beat}`;
}
