// Standalone shim for the artifact SDK's actionFields macro: the same
// input limits the server request schemas enforce (maxLength / required),
// so the copied UI behaves identically. Unknown fields spread to nothing;
// the server still validates everything with zod.
type FieldProps = { maxLength?: number; required?: boolean; minLength?: number };

const FIELDS: Record<string, Record<string, FieldProps>> = {
  register: {
    name: { maxLength: 80, minLength: 2, required: true },
    identifier: { maxLength: 120, minLength: 3, required: true },
    password: { maxLength: 100, minLength: 6, required: true },
    region: { maxLength: 80 },
  },
  login: {
    identifier: { maxLength: 120, required: true },
    password: { maxLength: 100, required: true },
  },
  updateProfile: {
    name: { maxLength: 80, minLength: 2, required: true },
    phone: { maxLength: 30 },
    region: { maxLength: 80 },
  },
  changePassword: {
    current: { maxLength: 100, required: true },
    next: { maxLength: 100, minLength: 6, required: true },
  },
  createInquiry: {
    customerName: { maxLength: 80, minLength: 2, required: true },
    customerPhone: { maxLength: 30, minLength: 5, required: true },
    region: { maxLength: 80 },
    message: { maxLength: 1000 },
  },
  createBooking: {
    customerName: { maxLength: 80, minLength: 2, required: true },
    customerPhone: { maxLength: 30, minLength: 5, required: true },
    region: { maxLength: 80 },
    note: { maxLength: 500 },
  },
  createCurtainOrder: {
    customerName: { maxLength: 80 },
    customerPhone: { maxLength: 30 },
    region: { maxLength: 80 },
  },
  addComment: { body: { maxLength: 1000, required: true } },
  savePost: { text: { maxLength: 3000 } },
  saveProduct: {
    name: { maxLength: 160, minLength: 2, required: true },
    description: { maxLength: 2000 },
    currency: { maxLength: 30 },
  },
  saveCategory: {
    name: { maxLength: 80, minLength: 2, required: true },
    description: { maxLength: 400 },
  },
  saveOffer: {
    title: { maxLength: 160, minLength: 2, required: true },
    body: { maxLength: 1000 },
  },
};

export function actionFields<T>(): Record<string, Record<string, FieldProps>> {
  return new Proxy(FIELDS, {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      const group = target[prop] ?? {};
      return new Proxy(group, {
        get(g, field) {
          if (typeof field !== "string") return undefined;
          return g[field] ?? {};
        },
      });
    },
  });
}
