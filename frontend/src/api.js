async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const admin = (token, path, options = {}) => request(`/admin${path}`, { ...options, headers: { Authorization: `Bearer ${token}` } });

export const api = {
  settings: () => request('/settings'),
  categories: () => request('/categories'),
  brands: () => request('/brands'),
  products: (params = {}) => request(`/products?${new URLSearchParams(params)}`),
  product: (id) => request(`/products/${encodeURIComponent(id)}`),
  createCheckoutSession: (body) => request('/checkout/session', { method: 'POST', body: JSON.stringify(body) }),
  paymentStatus: (id, sessionId) => request(`/orders/${encodeURIComponent(id)}/payment-status?${new URLSearchParams({ session_id: sessionId })}`),
  adminOrders: (token) => admin(token, '/orders'),
  adminDeleteOrders: (token, ids) => admin(token, '/orders', { method: 'DELETE', body: JSON.stringify({ ids }) }),
  adminSetStatus: (token, id, status) => admin(token, `/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  adminPayments: (token) => admin(token, '/payments'),
  adminSetPayments: (token, stripeEnabled) => admin(token, '/payments', { method: 'PUT', body: JSON.stringify({ stripeEnabled }) }),
  adminScan: (token) => admin(token, '/scan'),
  adminStartScan: (token) => admin(token, '/scan', { method: 'POST' }),
  adminTrends: (token) => admin(token, '/trends'),
  adminStartTrends: (token) => admin(token, '/trends', { method: 'POST' }),
};

export const money = (value, currency = 'SGD') => {
  const text = new Intl.NumberFormat('en-SG', { style: 'currency', currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value);
  return currency === 'SGD' ? text.replace('$', 'S$') : text; // en-SG shows a bare "$", which is ambiguous
};
