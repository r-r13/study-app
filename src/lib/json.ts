// Models often forget to double the backslashes of LaTeX inside JSON. Then
// "\text" reads as a tab plus "ext", and "\sin" isn't valid JSON at all.

// Commands that begin like a JSON escape. A tab or newline can be genuine, so
// those two need the whole command name; \b, \f and \r never are.
const LATEX =
  /^(?:[bf][a-z]|r[a-z]|t(?:ext|imes|heta|an|au|frac|riangle|ilde|op|o)(?![a-z])|t(?:ext|riangle)[a-z]+|n(?:abla|eq|eg|ot|u|e)(?![a-z])|n(?:ot)?(?:rightarrow|leftarrow|subseteq|mid|parallel)(?![a-z]))/;

/** Parses a model's JSON reply, keeping its LaTeX intact. */
export function parseModelJson(raw: string): unknown {
  const repaired = raw.replace(
    /\\(u[0-9a-fA-F]{4}|[\s\S])/g,
    (match, escape: string, at: number) => {
      const isLatex = /^[bfnrt]$/.test(escape)
        ? LATEX.test(raw.slice(at + 1, at + 20))
        : !/^(?:["\\/]|u.{4})$/.test(escape);
      return isLatex ? `\\${match}` : match;
    }
  );
  return JSON.parse(repaired);
}
