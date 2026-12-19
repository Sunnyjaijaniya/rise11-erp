import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Branch, Company, FinancialYear, UserProfile } from '../types/erp';

interface AuthContextValue {
  user: UserProfile | null;
  companies: Company[];
  activeCompany: Company | null;
  activeBranch: Branch | null;
  activeFy: FinancialYear | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  switchCompany: (companyId: string) => Promise<void>;
  selectBranch: (branchId: string) => void;
  selectFy: (fyId: string) => void;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [permissionsByCompany, setPermissionsByCompany] = useState<Record<string, string[]>>({});
  const [activeCompanyId, setActiveCompanyId] = useState<string>(localStorage.getItem('r11_company_id') || '');
  const [activeBranchId, setActiveBranchId] = useState<string>(localStorage.getItem('r11_branch_id') || '');
  const [activeFyId, setActiveFyId] = useState<string>(localStorage.getItem('r11_fy_id') || '');
  const [loading, setLoading] = useState<boolean>(true);

  const syncContextDefaults = (comps: Company[], preferredCompanyId?: string | null) => {
    const comp = comps.find((c) => c.id === preferredCompanyId) || comps[0] || null;
    if (comp) {
      setActiveCompanyId(comp.id);
      localStorage.setItem('r11_company_id', comp.id);

      const branch = comp.branches.find((b) => b.id === activeBranchId) || comp.branches[0] || null;
      if (branch) {
        setActiveBranchId(branch.id);
        localStorage.setItem('r11_branch_id', branch.id);
      }

      const fy = comp.financialYears.find((f) => f.id === activeFyId) || comp.financialYears.find((f) => f.isActive) || comp.financialYears[0] || null;
      if (fy) {
        setActiveFyId(fy.id);
        localStorage.setItem('r11_fy_id', fy.id);
      }
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('r11_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        setCompanies(res.data.companies || []);
        setPermissionsByCompany(res.data.permissionsByCompany || {});
        syncContextDefaults(
          res.data.companies || [],
          localStorage.getItem('r11_company_id') || res.data.user?.defaultCompanyId
        );
      })
      .catch(() => {
        localStorage.removeItem('r11_token');
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('r11_token', res.data.token);
    setUser(res.data.user);
    setCompanies(res.data.companies || []);
    setPermissionsByCompany(res.data.permissionsByCompany || {});
    syncContextDefaults(res.data.companies || [], res.data.user?.defaultCompanyId);
  };

  const logout = () => {
    localStorage.removeItem('r11_token');
    localStorage.removeItem('r11_company_id');
    localStorage.removeItem('r11_branch_id');
    localStorage.removeItem('r11_fy_id');
    setUser(null);
    setCompanies([]);
  };

  const switchCompany = async (companyId: string) => {
    localStorage.setItem('r11_company_id', companyId);
    const res = await api.post('/auth/switch-company', { companyId });
    setCompanies(res.data.companies || []);
    setPermissionsByCompany(res.data.permissionsByCompany || {});
    syncContextDefaults(res.data.companies || [], companyId);
    window.location.reload();
  };

  const selectBranch = (branchId: string) => {
    setActiveBranchId(branchId);
    localStorage.setItem('r11_branch_id', branchId);
    window.location.reload();
  };

  const selectFy = (fyId: string) => {
    setActiveFyId(fyId);
    localStorage.setItem('r11_fy_id', fyId);
    window.location.reload();
  };

  const activeCompany = companies.find((c) => c.id === activeCompanyId) || companies[0] || null;
  const activeBranch = activeCompany?.branches.find((b) => b.id === activeBranchId) || activeCompany?.branches[0] || null;
  const activeFy = activeCompany?.financialYears.find((f) => f.id === activeFyId) || activeCompany?.financialYears[0] || null;

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    const list = permissionsByCompany[activeCompanyId] || [];
    return list.includes(perm);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        companies,
        activeCompany,
        activeBranch,
        activeFy,
        loading,
        login,
        logout,
        switchCompany,
        selectBranch,
        selectFy,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
