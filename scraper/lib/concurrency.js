// Run a worker over items with at most `concurrency` in flight at once. Each
// item is independent, so this is just a bounded pool: start `concurrency`
// workers that pull from a shared cursor until the list is done.
export async function pMap(items, worker, concurrency) {
  let index = 0;
  async function runner() {
    while (index < items.length) {
      const current = index++;
      await worker(items[current], current);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, runner);
  await Promise.all(runners);
}
