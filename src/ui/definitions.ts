/** Word definitions live in a separate ~150 kB (gzip) chunk, fetched on first use. */
let pending: Promise<Readonly<Record<string, string>>> | null = null;

export function loadDefinitions(): Promise<Readonly<Record<string, string>>> {
  pending ??= import('../data/definitions.generated.json')
    .then((m) => m.default as Record<string, string>)
    .catch(() => {
      pending = null; // offline before first load: try again next time
      return {};
    });
  return pending;
}
