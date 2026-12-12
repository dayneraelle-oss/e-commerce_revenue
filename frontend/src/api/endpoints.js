import client from "./client";

async function toPage(requestPromise) {
  const response = await requestPromise;
  const payload = response.data;
  if (payload && !Array.isArray(payload) && Array.isArray(payload.items)) {
    return {
      ...response,
      data: payload.items,
      total: payload.total,
      skip: payload.skip,
      limit: payload.limit,
    };
  }
  return response;
}

export const authApi = {
  login: (payload) => client.post("/auth/login", payload),
  register: (payload) => client.post("/auth/register", payload),
  refresh: (refreshToken) =>
    client.post("/auth/refresh", { refresh_token: refreshToken }),
  me: () => client.get("/auth/me"),
  listAdmins: () => client.get("/auth/admins"),
  createAdmin: (payload) => client.post("/auth/admins", payload),
};

export const customerApi = {
  list: (params) => toPage(client.get("/customers", { params })),
  get: (id) => client.get(`/customers/${id}`),
  create: (payload) => client.post("/customers", payload),
  update: (id, payload) => client.put(`/customers/${id}`, payload),
  remove: (id) => client.delete(`/customers/${id}`),
};

export const categoryApi = {
  list: (params) => toPage(client.get("/categories", { params })),
  get: (id) => client.get(`/categories/${id}`),
  create: (payload) => client.post("/categories", payload),
  update: (id, payload) => client.put(`/categories/${id}`, payload),
  remove: (id) => client.delete(`/categories/${id}`),
};

export const productApi = {
  list: (params) => toPage(client.get("/products", { params })),
  get: (id) => client.get(`/products/${id}`),
  create: (payload) => client.post("/products", payload),
  update: (id, payload) => client.put(`/products/${id}`, payload),
  remove: (id) => client.delete(`/products/${id}`),
};

export const orderApi = {
  list: (params) => toPage(client.get("/orders", { params })),
  get: (id) => client.get(`/orders/${id}`),
  create: (payload) => client.post("/orders", payload),
  update: (id, payload) => client.put(`/orders/${id}`, payload),
  remove: (id) => client.delete(`/orders/${id}`),
};

export const paymentApi = {
  list: (params) => toPage(client.get("/payments", { params })),
  get: (id) => client.get(`/payments/${id}`),
  create: (payload) => client.post("/payments", payload),
  update: (id, payload) => client.put(`/payments/${id}`, payload),
  remove: (id) => client.delete(`/payments/${id}`),
};

export const revenueApi = {
  summary: () => client.get("/revenue/summary"),
  daily: () => client.get("/revenue/daily"),
  monthly: () => client.get("/revenue/monthly"),
  yearly: () => client.get("/revenue/yearly"),
  dashboard: () => client.get("/revenue/dashboard"),
  topProducts: (limit = 5) =>
    client.get("/revenue/top-products", { params: { limit } }),
  byCategory: () => client.get("/revenue/by-category"),
  ordersPerMonth: () => client.get("/revenue/orders-per-month"),
  growth: () => client.get("/revenue/growth"),
};
