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

  /** Usuario de la sesión actual (usa el token de setToken, si hay). */
  me(): Promise<APIResponse> {
    return this.get('/auth/me');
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

  /** true si el usuario existe en la API (para elegir uno sin carritos sin escribir ids en el código). */
  /** Total de usuarios del ambiente (para buscar casos de borde como un usuario sin carritos). */
  async userTotal(): Promise<number> {
    const body = (await (await this.get('/users', { limit: 1 })).json()) as { total: number };
    return body.total;
  }
}
