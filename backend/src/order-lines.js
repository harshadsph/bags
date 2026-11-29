export class OrderLineError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createOrderLine(product, item) {
  const { id, qty, variantId } = item;
  const quantity = Number(qty);
  const variants = product.variants || [];
  let variant;

  if (variants.length) {
    if (!variantId) throw new OrderLineError(409, `Please select a colour for ${product.name}`);
    variant = variants.find((candidate) => String(candidate.id) === String(variantId));
    if (!variant) throw new OrderLineError(409, `The selected colour for ${product.name} is no longer available`);
    if (!variant.available) throw new OrderLineError(409, `${variant.color} is sold out`);
  }

  const stock = variant?.stock ?? product.stock;
  const price = variant?.price ?? product.price;
  if (!Number.isInteger(quantity) || quantity < 1) throw new OrderLineError(400, `Invalid quantity for ${product.name}`);
  if (quantity > stock) throw new OrderLineError(409, `Only ${stock} available of ${product.name}`);

  const line = {
    id,
    name: product.name,
    brand: product.brand,
    price,
    qty: quantity,
    subtotal: price * quantity,
    curated: product.curated,
  };
  if (variant) Object.assign(line, { variantId: variant.id, color: variant.color });
  if (product.curated) {
    Object.assign(line, {
      retailer: product.retailer,
      sourceUrl: variant?.sourceUrl || product.sourceUrl,
      sourcePrice: variant?.sourcePrice ?? product.sourcePrice,
      sourceCurrency: variant?.sourceCurrency || product.sourceCurrency,
    });
  }
  return line;
}
