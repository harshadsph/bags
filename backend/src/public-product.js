export function publicProduct({ sourceUrl, sourcePrice, sourceCurrency, retailer, trendPick, variants, ...product }) {
  return {
    ...product,
    ...(variants ? {
      variants: variants.map(({ id, color, price, currency, stock, available, image, images }) => ({
        id, color, price, currency, stock, available, image, images,
      })),
    } : {}),
  };
}
