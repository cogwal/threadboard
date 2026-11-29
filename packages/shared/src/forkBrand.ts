// Fork (Threadboard): upstream copy names "T3 Code"; the web and desktop clients render it as
// "Threadboard". Only message templates are branded: variable values such as thread titles and
// paths are user data and pass through untouched.
const UPSTREAM_NAME = "T3 Code";
const FORK_NAME = "Threadboard";
const SHIELDED_VALUE = /(\d+)/gu;

export function brandText<V>(value: V): V {
  return typeof value === "string" && value.includes(UPSTREAM_NAME)
    ? (value.replaceAll(UPSTREAM_NAME, FORK_NAME) as V)
    : value;
}

/**
 * Swaps each variable value that names T3 Code for a private-use token, collecting the value in
 * `values`. Returns the same object when nothing needed shielding.
 */
export function shieldVariables<V extends object | null | undefined>(
  variables: V,
  values: string[],
): V {
  if (variables === null || variables === undefined) return variables;
  let shielded: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(variables)) {
    if (key.startsWith("$") || typeof value !== "string" || !value.includes(UPSTREAM_NAME)) {
      continue;
    }
    shielded ??= { ...variables };
    shielded[key] = `${values.length}`;
    values.push(value);
  }
  return (shielded ?? variables) as V;
}

/** Brands resolved text, then puts the shielded variable values back. */
export function brandResolved(text: string, values: readonly string[]): string {
  const branded = brandText(text);
  return values.length === 0
    ? branded
    : branded.replace(SHIELDED_VALUE, (token, index: string) => values[Number(index)] ?? token);
}
