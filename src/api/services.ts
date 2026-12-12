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
