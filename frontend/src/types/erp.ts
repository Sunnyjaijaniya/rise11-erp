export interface Branch {
  id: string;
  companyId: string;
  code: string;
  name: string;
  city?: string;
  state?: string;
  isActive: boolean;
}

export interface FinancialYear {
  id: string;
  companyId: string;
  code: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isClosed: boolean;
}

export interface Company {
  id: string;
  code: string;
  name: string;
  legalName?: string;
  gstin?: string;
  city?: string;
  state?: string;
  currency: string;
  timezone: string;
  branches: Branch[];
  financialYears: FinancialYear[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  phone?: string;
  isSuperAdmin: boolean;
  defaultCompanyId: string | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}
