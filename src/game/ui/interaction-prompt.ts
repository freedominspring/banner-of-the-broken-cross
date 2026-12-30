/** The HUD must display the authoritative cost even when an interaction's
 * prose omitted it. Do not guess prices from names or affordability. */
export function interactionPromptText(text: string, cost: number): string {
  if (!Number.isFinite(cost) || cost <= 0) return text;
  const price = `${cost} Valor`;
  // Tower prompts may already include the price and an affordability hint.
  const normalized = text.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const alreadyPriced = new RegExp(`(?:^|\\D)${cost}\\s+Valor\\b`, 'i').test(normalized);
  return alreadyPriced ? text : `${text} · ${price}`;
}
