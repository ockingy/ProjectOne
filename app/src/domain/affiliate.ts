/**
 * Seller links. Each seller has a URL template with a {q} placeholder for the search term.
 * Templates come from EXPO_PUBLIC_AFFILIATE_TEMPLATE_ECP / _GSF; until real affiliate
 * templates exist they default to the sellers' plain search pages.
 */
export interface Seller {
  id: 'ecp' | 'gsf';
  name: string;
  defaultTemplate: string;
}

// TODO(confirm): the sellers' search URL formats.
export const SELLERS: Seller[] = [
  {
    id: 'ecp',
    name: 'Euro Car Parts',
    defaultTemplate: 'https://www.eurocarparts.com/search?q={q}',
  },
  { id: 'gsf', name: 'GSF Car Parts', defaultTemplate: 'https://www.gsfcarparts.com/search?q={q}' },
];

export const AFFILIATE_NOTICE =
  "Affiliate links. We may earn commission. Check fit on the seller's site.";

/** A usable template is https and has exactly the {q} placeholder somewhere. */
export function isValidTemplate(template: string | undefined): template is string {
  return !!template && template.startsWith('https://') && template.includes('{q}');
}

export function buildSellerUrl(
  seller: Seller,
  searchTerm: string,
  car: { make: string; model: string } | null,
  configured?: string,
): string {
  const template = isValidTemplate(configured) ? configured : seller.defaultTemplate;
  const query = [car?.make, car?.model, searchTerm].filter(Boolean).join(' ').trim();
  return template.split('{q}').join(encodeURIComponent(query));
}

export function configuredTemplate(id: Seller['id']): string | undefined {
  // Expo inlines EXPO_PUBLIC_* only when accessed with a literal name.
  return id === 'ecp'
    ? process.env.EXPO_PUBLIC_AFFILIATE_TEMPLATE_ECP
    : process.env.EXPO_PUBLIC_AFFILIATE_TEMPLATE_GSF;
}
