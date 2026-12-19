import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('r11_token');
  const companyId = localStorage.getItem('r11_company_id');
  const branchId = localStorage.getItem('r11_branch_id');
  const fyId = localStorage.getItem('r11_fy_id');

  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (companyId) config.headers['x-company-id'] = companyId;
  if (branchId) config.headers['x-branch-id'] = branchId;
  if (fyId) config.headers['x-financial-year-id'] = fyId;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('r11_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export function getDownloadUrl(path: string): string {
  const token = localStorage.getItem('r11_token') || '';
  const sep = path.includes('?') ? '&' : '?';
  return `/api${path}${sep}token=${encodeURIComponent(token)}`;
}
