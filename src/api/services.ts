import type { APIResponse } from '@playwright/test';
import { ApiClient } from './ApiClient';

/** Endpoints de catálogo (dummyjson en los ambientes demo). */
export class ProductsApi extends ApiClient {
  list(params: { limit?: number; skip?: number } = {}): Promise<APIResponse> {
    return this.get('/products', params);
  }

  byId(id: number): Promise<APIResponse> {
    return this.get(`/products/${String(id)}`);
  }

  search(q: string): Promise<APIResponse> {
    return this.get('/products/search', { q });
  }
}

export class AuthApi extends ApiClient {
  login(username: string, password: string): Promise<APIResponse> {
    return this.post('/auth/login', { username, password, expiresInMins: 30 });
  }
}

/** Endpoints de carritos (SCRUM-40). */
export class CartsApi extends ApiClient {
  list(params: { limit?: number; skip?: number } = {}): Promise<APIResponse> {
    return this.get('/carts', params);
  }

  byId(id: number | string): Promise<APIResponse> {
    return this.get(`/carts/${String(id)}`);
  }

  byUser(userId: number): Promise<APIResponse> {
    return this.get(`/carts/user/${String(userId)}`);
  }

  add(cart: unknown): Promise<APIResponse> {
    return this.post('/carts/add', cart);
  }

  /** Total de usuarios de la API (para elegir uno sin carritos sin escribir ids en el código). */
  async userCount(): Promise<number> {
    const res = await this.get('/users', { limit: 1, select: 'id' });
    return ((await res.json()) as { total: number }).total;
  }
}
