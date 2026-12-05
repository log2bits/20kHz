// Turns what someone pasted into the search bar into words to search for.

/** What to search for. A pasted squig.link share link searches for the first curve it
 *  shares, so ".../?share=DAISO_1657" finds DAISO 1657. */
export function searchText(query: string): string {
  let url: URL;
  try {
    url = new URL(query.trim());
  } catch {
    return query;
  }
  const shared = url.searchParams.get("share");
  if (!shared) return query;
  return shared.split(",")[0].replace(/_/g, " ");
}
