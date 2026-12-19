import express from 'express';
import cors from 'cors';
import path from 'path';
import jwt from 'jsonwebtoken';
import { sendExcelWorkbook } from './utils/excelExport';
import { sendGrnPdf, sendPartyLedgerPdf, sendPaymentAdvicePdf, sendPurchaseOrderPdf, sendSalesOrderPdf } from './utils/pdfExport';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const JWT_SECRET = 'rise11-demo-secret';
const PORT = Number(process.env.PORT || 4000);

// ============================================================================
// IN-MEMORY DUMMY DATA (MULTI-COMPANY, FULL DATA FLOW, NO DB REQUIRED)
// ============================================================================

const companies = [
  {
    id: 'comp-r11',
    code: 'R11',
    name: 'RAISE 11 Infra & Trading Pvt Ltd',
    legalName: 'RAISE 11 Infrastructure & Trading Private Limited',
    gstin: '27AABCR1122F1Z5',
    city: 'Pune',
    state: 'Maharashtra',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    isActive: true,
    branches: [
      { id: 'br-pune', companyId: 'comp-r11', code: 'PUNE', name: 'Pune Head Office & Depot A', isActive: true },
      { id: 'br-navi', companyId: 'comp-r11', code: 'NAVI', name: 'Navi Mumbai Yard', isActive: true },
    ],
    financialYears: [
      { id: 'fy-r11-26', companyId: 'comp-r11', code: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isActive: true, isClosed: false },
    ],
  },
  {
    id: 'comp-r11l',
    code: 'R11L',
    name: 'RAISE 11 Logistics & Aggregates LLP',
    legalName: 'RAISE 11 Logistics & Aggregates LLP',
    gstin: '24AAFFR1188G1Z2',
    city: 'Ahmedabad',
    state: 'Gujarat',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    isActive: true,
    branches: [
      { id: 'br-ahm', companyId: 'comp-r11l', code: 'AHM', name: 'Ahmedabad Hub', isActive: true },
    ],
    financialYears: [
      { id: 'fy-r11l-26', companyId: 'comp-r11l', code: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isActive: true, isClosed: false },
    ],
  },
];

const users: any[] = [
  { id: 'u-admin', email: 'admin@rise11.in', name: 'Rajesh Sharma (Super Admin)', phone: '+91 98200 11001', isSuperAdmin: true, isActive: true, defaultCompanyId: 'comp-r11' },
  { id: 'u-ops', email: 'ops@rise11.in', name: 'Vikram Deshmukh (Planner - Senior)', phone: '+91 98200 11002', isSuperAdmin: false, isActive: true, defaultCompanyId: 'comp-r11' },
  { id: 'u-acc', email: 'accounts@rise11.in', name: 'Priya Kulkarni (Accounts - Senior)', phone: '+91 98200 11003', isSuperAdmin: false, isActive: true, defaultCompanyId: 'comp-r11' },
];

const permissions = [
  { id: 'p-1', code: 'masters:read', module: 'Masters', action: 'read', description: 'View masters' },
  { id: 'p-2', code: 'masters:write', module: 'Masters', action: 'write', description: 'Create/edit masters' },
  { id: 'p-3', code: 'po:read', module: 'Purchase Orders', action: 'read', description: 'View POs' },
  { id: 'p-4', code: 'po:create', module: 'Purchase Orders', action: 'create', description: 'Create POs' },
  { id: 'p-5', code: 'po:approve', module: 'Purchase Orders', action: 'approve', description: 'Approve/reject POs' },
  { id: 'p-6', code: 'so:read', module: 'Sales Orders', action: 'read', description: 'View SOs' },
  { id: 'p-7', code: 'so:create', module: 'Sales Orders', action: 'create', description: 'Create SOs' },
  { id: 'p-8', code: 'so:approve', module: 'Sales Orders', action: 'approve', description: 'Approve/reject SOs' },
  { id: 'p-9', code: 'logistics:read', module: 'Logistics', action: 'read', description: 'View logistics & fleet' },
  { id: 'p-10', code: 'logistics:write', module: 'Logistics', action: 'write', description: 'Plan & dispatch vehicles' },
  { id: 'p-11', code: 'grn:read', module: 'GRN', action: 'read', description: 'View GRNs' },
  { id: 'p-12', code: 'grn:create', module: 'GRN', action: 'create', description: 'Create unverified GRNs' },
  { id: 'p-13', code: 'grn:verify', module: 'GRN', action: 'verify', description: 'Verify GRNs & post ledger' },
  { id: 'p-14', code: 'accounting:read', module: 'Accounting', action: 'read', description: 'View balances & ledgers' },
  { id: 'p-15', code: 'accounting:write', module: 'Accounting', action: 'write', description: 'Record payments & follow-ups' },
  { id: 'p-16', code: 'accounting:approve', module: 'Accounting', action: 'approve', description: 'Approve & reverse entries' },
  { id: 'p-17', code: 'transfers:read', module: 'Transfers', action: 'read', description: 'View inter-company transfers' },
  { id: 'p-18', code: 'transfers:write', module: 'Transfers', action: 'write', description: 'Initiate transfers' },
  { id: 'p-19', code: 'transfers:approve', module: 'Transfers', action: 'approve', description: 'Approve transfers' },
  { id: 'p-20', code: 'reports:read', module: 'Reports', action: 'read', description: 'View KPIs & reports' },
  { id: 'p-21', code: 'admin:manage', module: 'Admin', action: 'manage', description: 'Manage users, roles & settings' },
  { id: 'p-22', code: 'audit:read', module: 'Audit', action: 'read', description: 'View audit logs' },
];

const roles: any[] = [
  { id: 'r-admin', code: 'COMPANY_ADMIN', name: 'Super Admin / Company Admin', permissionIds: permissions.map((p) => p.id) },
  { id: 'r-mgmt', code: 'MANAGEMENT', name: 'Management', permissionIds: ['p-1', 'p-3', 'p-5', 'p-6', 'p-8', 'p-9', 'p-11', 'p-14', 'p-17', 'p-20', 'p-22'] },
  { id: 'r-acc-sr', code: 'ACCOUNTS_SENIOR', name: 'Accounts - Senior', permissionIds: ['p-1', 'p-3', 'p-6', 'p-11', 'p-13', 'p-14', 'p-15', 'p-16', 'p-17', 'p-19', 'p-20'] },
  { id: 'r-acc-jr', code: 'ACCOUNTS_JUNIOR', name: 'Accounts - Junior', permissionIds: ['p-1', 'p-3', 'p-6', 'p-11', 'p-14', 'p-15', 'p-20'] },
  { id: 'r-pln-sr', code: 'PLANNER_SENIOR', name: 'Planner - Senior', permissionIds: ['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'p-7', 'p-8', 'p-9', 'p-10', 'p-11', 'p-12', 'p-13', 'p-20'] },
  { id: 'r-pln-jr', code: 'PLANNER_JUNIOR', name: 'Planner - Junior', permissionIds: ['p-1', 'p-3', 'p-6', 'p-9', 'p-10', 'p-11', 'p-12', 'p-20'] },
];

const userCompanyRoles: any[] = [
  { id: 'ucr-1', userId: 'u-admin', companyId: 'comp-r11', branchId: 'br-pune', roleId: 'r-admin' },
  { id: 'ucr-2', userId: 'u-admin', companyId: 'comp-r11l', branchId: 'br-ahm', roleId: 'r-admin' },
  { id: 'ucr-3', userId: 'u-ops', companyId: 'comp-r11', branchId: 'br-pune', roleId: 'r-pln-sr' },
  { id: 'ucr-4', userId: 'u-acc', companyId: 'comp-r11', branchId: 'br-pune', roleId: 'r-acc-sr' },
];

function computePermsForUser(userId: string) {
  const byComp: Record<string, string[]> = {};
  for (const ucr of userCompanyRoles.filter((x) => x.userId === userId)) {
    const role = roles.find((r) => r.id === ucr.roleId);
    if (!role) continue;
    if (!byComp[ucr.companyId]) byComp[ucr.companyId] = [];
    for (const pid of role.permissionIds) {
      const p = permissions.find((x) => x.id === pid);
      if (p && !byComp[ucr.companyId].includes(p.code)) {
        byComp[ucr.companyId].push(p.code);
      }
    }
  }
  return byComp;
}

const units = [
  { id: 'unit-mt', companyId: 'comp-r11', code: 'MT', name: 'Metric Ton' },
  { id: 'unit-cft', companyId: 'comp-r11', code: 'CFT', name: 'Cubic Feet' },
  { id: 'unit-brass', companyId: 'comp-r11', code: 'BRASS', name: 'Brass (100 Cu.Ft)' },
  { id: 'unit-bag', companyId: 'comp-r11', code: 'BAG', name: '50kg Bag' },
];

const materials: any[] = [
  { id: 'mat-1', companyId: 'comp-r11', code: 'MAT-AGG20', name: '20mm Crushed Aggregate', category: 'Aggregates', hsnCode: '2517', unitId: 'unit-mt', unit: units[0], defaultPurchaseRate: 680, defaultSaleRate: 920, gstPercent: 5, tolerancePercent: 2.0, minStock: 200, currentStock: 640 },
  { id: 'mat-2', companyId: 'comp-r11', code: 'MAT-MSAND', name: 'Washed M-Sand (Plastering)', category: 'Sand', hsnCode: '2505', unitId: 'unit-mt', unit: units[0], defaultPurchaseRate: 740, defaultSaleRate: 1020, gstPercent: 5, tolerancePercent: 1.5, minStock: 250, currentStock: 180 },
  { id: 'mat-3', companyId: 'comp-r11', code: 'MAT-OPC53', name: 'OPC 53 Grade Cement', category: 'Cement', hsnCode: '2523', unitId: 'unit-bag', unit: units[3], defaultPurchaseRate: 365, defaultSaleRate: 415, gstPercent: 28, tolerancePercent: 0.5, minStock: 500, currentStock: 1450 },
  { id: 'mat-4', companyId: 'comp-r11', code: 'MAT-GSB', name: 'Granular Sub-Base (GSB)', category: 'Aggregates', hsnCode: '2517', unitId: 'unit-cft', unit: units[1], defaultPurchaseRate: 34, defaultSaleRate: 48, gstPercent: 5, tolerancePercent: 3.0, minStock: 1500, currentStock: 3200 },
  { id: 'mat-5', companyId: 'comp-r11l', code: 'MAT-AGG10', name: '10mm Grit Aggregate', category: 'Aggregates', hsnCode: '2517', unitId: 'unit-mt', unit: units[0], defaultPurchaseRate: 710, defaultSaleRate: 960, gstPercent: 5, tolerancePercent: 2.0, minStock: 150, currentStock: 420 },
  { id: 'mat-6', companyId: 'comp-r11l', code: 'MAT-DUST', name: 'Crusher Stone Dust', category: 'Sand', hsnCode: '2505', unitId: 'unit-mt', unit: units[0], defaultPurchaseRate: 520, defaultSaleRate: 750, gstPercent: 5, tolerancePercent: 2.5, minStock: 200, currentStock: 510 },
];

const vendors: any[] = [
  { id: 'v-1', companyId: 'comp-r11', code: 'CRU-001', name: 'Deccan Stone Crushers', vendorType: 'CRUSHER', gstin: '27AABCD4411K1Z8', phone: '+91 97650 11890', address: 'Wagholi Quarry Zone, Pune', creditDays: 30, openingBalance: 0 },
  { id: 'v-2', companyId: 'comp-r11', code: 'CRU-002', name: 'Sahyadri Basalt Crushers', vendorType: 'CRUSHER', gstin: '27AABCS8821M1Z1', phone: '+91 98220 55412', address: 'Lonavala Crusher Belt, Pune', creditDays: 15, openingBalance: 0 },
  { id: 'v-3', companyId: 'comp-r11l', code: 'CRU-101', name: 'Saurashtra Black Trap Crushers', vendorType: 'CRUSHER', gstin: '24AABCS9910L1Z4', phone: '+91 98250 33110', address: 'Chotila Highway, Rajkot', creditDays: 30, openingBalance: 0 },
];

const clients: any[] = [
  { id: 'c-1', companyId: 'comp-r11', code: 'CLI-001', name: 'Apex Infra Builders', gstin: '27AABCA9912D1Z4', phone: '+91 98201 88770', billingAddress: 'Baner Road, Pune', shippingAddress: 'Skyline Tower Phase II, Hinjewadi', creditLimit: 5000000, openingBalance: 0 },
  { id: 'c-2', companyId: 'comp-r11', code: 'CLI-002', name: 'MetroLink Contractors', gstin: '27AABCM3341P1Z9', phone: '+91 98112 77320', billingAddress: 'Vashi, Navi Mumbai', shippingAddress: 'Ring Road Flyover Pier 9, Pune', creditLimit: 7500000, openingBalance: 0 },
  { id: 'c-3', companyId: 'comp-r11l', code: 'CLI-101', name: 'Gujarat Expressway JV', gstin: '24AABCG5512H1Z1', phone: '+91 98795 22011', billingAddress: 'SG Highway, Ahmedabad', shippingAddress: 'Dholera Expressway Pkg 4', creditLimit: 8000000, openingBalance: 0 },
];

const transporters: any[] = [
  { id: 't-1', companyId: 'comp-r11', code: 'TRN-001', name: 'Shivam Bulk Carriers', gstin: '27AABCS1120E1Z3', phone: '+91 98900 33221', tdsPercent: 1, openingBalance: 0 },
  { id: 't-2', companyId: 'comp-r11', code: 'TRN-002', name: 'Western Freight Movers', gstin: '27AABCW7740B1Z7', phone: '+91 97640 99812', tdsPercent: 1, openingBalance: 0 },
  { id: 't-3', companyId: 'comp-r11l', code: 'TRN-101', name: 'Kutch Highway Logistics', gstin: '24AABCK3321M1Z8', phone: '+91 98251 77440', tdsPercent: 1, openingBalance: 0 },
];

const vehicles: any[] = [
  { id: 'veh-1', companyId: 'comp-r11', transporterId: 't-1', transporter: transporters[0], registrationNo: 'MH-12-TR-4490', vehicleType: '16T Hyva Tipper', capacityMt: 18, driverName: 'Ramesh Yadav', driverPhone: '+91 98231 10022' },
  { id: 'veh-2', companyId: 'comp-r11', transporterId: 't-2', transporter: transporters[1], registrationNo: 'MH-14-CX-1904', vehicleType: '25T 12-Wheeler Dumper', capacityMt: 26, driverName: 'Vikram Singh', driverPhone: '+91 98231 40055' },
  { id: 'veh-3', companyId: 'comp-r11l', transporterId: 't-3', transporter: transporters[2], registrationNo: 'GJ-01-HT-7721', vehicleType: '25T Hyva', capacityMt: 25, driverName: 'Mahesh Patel', driverPhone: '+91 98252 66110' },
];

const purchaseOrders: any[] = [
  {
    id: 'po-1',
    docNumber: 'R11/2026-27/PO/0001',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    procurementMode: 'DIRECT_CRUSHER',
    vendorId: 'v-1',
    vendor: vendors[0],
    transporterId: 't-1',
    transporter: transporters[0],
    orderDate: '2026-12-10',
    subtotal: 68000,
    gstAmount: 3400,
    freightEstimate: 18000,
    totalAmount: 89400,
    approvalStatus: 'APPROVED',
    status: 'APPROVED',
    items: [{ material: materials[0], unit: units[0], qty: 100, rate: 680, gstPercent: 5, lineTotal: 71400 }],
  },
  {
    id: 'po-2',
    docNumber: 'R11/2026-27/PO/0002',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    procurementMode: 'TRANSPORTER_SOURCED',
    vendorId: 'v-2',
    vendor: vendors[1],
    transporterId: 't-2',
    transporter: transporters[1],
    orderDate: '2026-12-13',
    subtotal: 74000,
    gstAmount: 3700,
    freightEstimate: 15000,
    totalAmount: 92700,
    approvalStatus: 'PENDING_APPROVAL',
    status: 'PENDING_APPROVAL',
    items: [{ material: materials[1], unit: units[0], qty: 100, rate: 740, gstPercent: 5, lineTotal: 77700 }],
  },
];

const salesOrders: any[] = [
  {
    id: 'so-1',
    docNumber: 'R11/2026-27/SO/0001',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    clientId: 'c-1',
    client: clients[0],
    siteAddress: 'Skyline Tower Phase II, Hinjewadi',
    orderDate: '2026-12-10',
    expiryDate: '2027-01-10',
    salesPerson: 'Amitabh Verma',
    isInactive: false,
    supersededByDocNo: null,
    subtotal: 92000,
    gstAmount: 4600,
    totalAmount: 96600,
    approvalStatus: 'APPROVED',
    status: 'APPROVED',
    items: [{ material: materials[0], unit: units[0], qty: 100, deliveredQty: 18, rate: 920, gstPercent: 5, lineTotal: 96600 }],
  },
  {
    id: 'so-2',
    docNumber: 'R11/2026-27/SO/0002',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    clientId: 'c-2',
    client: clients[1],
    siteAddress: 'Ring Road Flyover Pier 9, Pune',
    orderDate: '2026-12-14',
    expiryDate: '2027-01-15',
    salesPerson: 'Neha Kulkarni',
    isInactive: false,
    supersededByDocNo: null,
    subtotal: 102000,
    gstAmount: 5100,
    totalAmount: 107100,
    approvalStatus: 'PENDING_APPROVAL',
    status: 'PENDING_APPROVAL',
    items: [{ material: materials[1], unit: units[0], qty: 100, deliveredQty: 0, rate: 1020, gstPercent: 5, lineTotal: 107100 }],
  },
];

const logisticsPlans: any[] = [
  {
    id: 'lp-1',
    docNumber: 'R11/2026-27/LP/0001',
    companyId: 'comp-r11',
    procurementMode: 'DIRECT_CRUSHER',
    purchaseOrder: purchaseOrders[0],
    salesOrder: salesOrders[0],
    transporter: transporters[0],
    client: clients[0],
    sourceLocation: 'Deccan Stone Crushers, Wagholi',
    destinationLocation: 'Skyline Tower Phase II, Hinjewadi',
    plannedDate: '2026-12-12',
    plannedQty: 100,
    freightRatePerMt: 180,
    estimatedFreight: 18000,
  },
];

const dispatches: any[] = [
  {
    id: 'dsp-1',
    docNumber: 'R11/2026-27/DSP/0001',
    companyId: 'comp-r11',
    logisticsPlanId: 'lp-1',
    vehicleNo: 'MH-12-TR-4490',
    vehicleType: '16T Hyva Tipper',
    vehicle: vehicles[0],
    transporter: transporters[0],
    driverName: 'Ramesh Yadav',
    driverPhone: '+91 98231 10022',
    lrNumber: 'LR-8821',
    ewayBillNo: 'EWB-2710099123',
    dispatchDate: '2026-12-12',
    loadedWeight: 18.4,
    freightRate: 180,
    freightAmount: 3240,
    loadingDocName: 'crusher-loading-4490.pdf',
    deliveryDocName: 'buyer-receiving-4490.pdf',
    cycleCompleted: true,
    status: 'COMPLETED',
    trackingHistory: [
      { status: 'PLANNED', at: '2026-12-12T09:00:00+05:30', note: 'Vehicle MH-12-TR-4490 assigned (Ramesh Yadav)' },
      { status: 'IN_TRANSIT', at: '2026-12-12T10:30:00+05:30', note: 'Material lifted from Deccan Stone Crushers (Loading Doc uploaded)' },
      { status: 'COMPLETED', at: '2026-12-12T14:45:00+05:30', note: 'Delivered & Receiving Doc uploaded at Skyline Tower Phase II' },
    ],
  },
  {
    id: 'dsp-2',
    docNumber: 'R11/2026-27/DSP/0002',
    companyId: 'comp-r11',
    logisticsPlanId: 'lp-1',
    vehicleNo: 'MH-14-CX-1904',
    vehicleType: '25T 12-Wheeler Dumper',
    vehicle: vehicles[1],
    transporter: transporters[1],
    driverName: 'Vikram Singh',
    driverPhone: '+91 98231 40055',
    lrNumber: 'LR-8910',
    ewayBillNo: 'EWB-2710099450',
    dispatchDate: '2026-12-14',
    loadedWeight: 25.0,
    freightRate: 170,
    freightAmount: 4250,
    loadingDocName: 'crusher-pickup-1904.pdf',
    deliveryDocName: null,
    cycleCompleted: false,
    status: 'IN_TRANSIT',
    trackingHistory: [
      { status: 'PLANNED', at: '2026-12-14T08:30:00+05:30', note: 'Vehicle MH-14-CX-1904 assigned (Vikram Singh)' },
      { status: 'IN_TRANSIT', at: '2026-12-14T11:15:00+05:30', note: 'Material lifted from Crusher — In Transit (awaiting buyer receiving doc)' },
    ],
  },
];

const grns: any[] = [
  {
    id: 'grn-1',
    docNumber: 'R11/2026-27/GRN/0001',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    grnType: 'MATERIAL',
    procurementMode: 'DIRECT_CRUSHER',
    verificationStatus: 'VERIFIED',
    vendorId: 'v-1',
    vendor: vendors[0],
    transporterId: 't-1',
    transporter: transporters[0],
    clientId: 'c-1',
    client: clients[0],
    grnDate: '2026-12-12',
    challanNo: 'CH-4490',
    challanQty: 18.4,
    weighbridgeGross: 28.2,
    weighbridgeTare: 10.2,
    weighbridgeNet: 18.0,
    shortageQty: 0.4,
    excessQty: 0,
    materialAmount: 12240,
    freightAmount: 3240,
    gstAmount: 612,
    deductionAmount: 272,
    deductionReason: '0.4 MT weighbridge shortage',
    netPayableAmount: 15820,
    clientBillAmount: 17388,
    items: [{ material: materials[0], unit: units[0], receivedQty: 18.0, rate: 680 }],
  },
  {
    id: 'grn-2',
    docNumber: 'R11/2026-27/GRN/0002',
    companyId: 'comp-r11',
    company: companies[0],
    branch: companies[0].branches[0],
    grnType: 'MATERIAL',
    procurementMode: 'TRANSPORTER_SOURCED',
    verificationStatus: 'UNVERIFIED',
    transporterId: 't-2',
    transporter: transporters[1],
    clientId: 'c-2',
    client: clients[1],
    grnDate: '2026-12-14',
    challanNo: 'WFM-991',
    challanQty: 25.0,
    weighbridgeGross: 36.8,
    weighbridgeTare: 12.0,
    weighbridgeNet: 24.8,
    shortageQty: 0.2,
    excessQty: 0,
    materialAmount: 18352,
    freightAmount: 4200,
    gstAmount: 917.6,
    deductionAmount: 0,
    netPayableAmount: 23469.6,
    clientBillAmount: 26560.8,
    items: [{ material: materials[1], unit: units[0], receivedQty: 24.8, rate: 740 }],
  },
];

const ledgerEntries: any[] = [
  { id: 'le-1', companyId: 'comp-r11', partyType: 'VENDOR', partyId: 'v-1', referenceDocNo: 'R11/2026-27/GRN/0001', direction: 'CREDIT', amount: 12580, entryDate: '2026-12-12', description: 'Material supply against GRN-0001' },
  { id: 'le-2', companyId: 'comp-r11', partyType: 'VENDOR', partyId: 'v-1', referenceDocNo: 'R11/2026-27/PAY/0001', direction: 'DEBIT', amount: 10000, entryDate: '2026-12-13', description: 'NEFT Payment' },
  { id: 'le-3', companyId: 'comp-r11', partyType: 'TRANSPORTER', partyId: 't-1', referenceDocNo: 'R11/2026-27/GRN/0001', direction: 'CREDIT', amount: 3240, entryDate: '2026-12-12', description: 'Freight against GRN-0001' },
  { id: 'le-4', companyId: 'comp-r11', partyType: 'CLIENT', partyId: 'c-1', referenceDocNo: 'R11/2026-27/GRN/0001', direction: 'DEBIT', amount: 17388, entryDate: '2026-12-12', description: 'Billed against GRN-0001' },
];

const payments: any[] = [
  { id: 'pay-1', docNumber: 'R11/2026-27/PAY/0001', companyId: 'comp-r11', paymentType: 'PAYMENT', partyType: 'VENDOR', partyId: 'v-1', paymentMode: 'NEFT', paymentDate: '2026-12-13', amount: 10000, referenceNo: 'UTR8841200' },
];

const followUps: any[] = [
  { id: 'fu-1', companyId: 'comp-r11', partyType: 'CLIENT', partyId: 'c-1', followUpDate: '2026-12-14', nextFollowUpDate: '2026-12-18', promisedAmount: 17388, contactPerson: 'Sandeep Joshi (Apex Infra)', remarks: 'Confirmed NEFT release after site engineer sign-off.', status: 'PROMISED' },
];

const reconciliations: any[] = [
  { id: 'rec-1', companyId: 'comp-r11', grn: grns[0], challanQty: 18.4, weighbridgeQty: 18.0, varianceQty: -0.4, deductionAmount: 272, status: 'ADJUSTED' },
];

const transfers: any[] = [
  { id: 'ict-1', docNumber: 'R11/2026-27/ICT/0001', fromCompanyId: 'comp-r11', fromCompany: companies[0], fromBranch: companies[0].branches[0], toCompanyId: 'comp-r11l', toCompany: companies[1], toBranch: companies[1].branches[0], transferType: 'STOCK', material: materials[0], qty: 40, amount: 27200, transferDate: '2026-12-14', status: 'PENDING_APPROVAL' },
];

const notifications: any[] = [
  { id: 'n-1', companyId: 'comp-r11', title: 'GRN R11/2026-27/GRN/0002 pending verification', message: 'Transporter-Sourced GRN for MetroLink Contractors awaits verification.', isRead: false },
  { id: 'n-2', companyId: 'comp-r11', title: 'PO R11/2026-27/PO/0002 awaiting approval', message: 'Purchase Order for ₹92,700 needs approval.', isRead: false },
];

const stockLedger: any[] = [
  { id: 'sl-1', companyId: 'comp-r11', movementDate: '2026-12-12', material: materials[0], movementType: 'DIRECT_IN', referenceDocNo: 'R11/2026-27/GRN/0001', qtyIn: 18, qtyOut: 0, balanceAfter: 658 },
  { id: 'sl-2', companyId: 'comp-r11', movementDate: '2026-12-12', material: materials[0], movementType: 'DIRECT_OUT', referenceDocNo: 'R11/2026-27/GRN/0001', qtyIn: 0, qtyOut: 18, balanceAfter: 640 },
];

const auditLogs: any[] = [
  { id: 'al-1', companyId: 'comp-r11', createdAt: new Date().toISOString(), user: users[0], entityType: 'GRN', entityId: 'grn-1', action: 'VERIFY' },
  { id: 'al-2', companyId: 'comp-r11', createdAt: new Date().toISOString(), user: users[1], entityType: 'PurchaseOrder', entityId: 'po-2', action: 'CREATE' },
];

const cid = (req: express.Request) => (req.headers['x-company-id'] as string) || 'comp-r11';
const matchSearch = (q: any, ...fields: (string | undefined | null)[]) => {
  if (!q || typeof q !== 'string' || !q.trim()) return true;
  const s = q.trim().toLowerCase();
  return fields.some((f) => (f || '').toLowerCase().includes(s));
};

// ============================================================================
// DEMO REST API ENDPOINTS
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', mode: 'DUMMY_DATA_DEMO', currency: 'INR', timezone: 'Asia/Kolkata' });
});

app.post('/api/auth/login', (req, res) => {
  const email = (req.body?.email || 'admin@rise11.in').toLowerCase();
  const user = users.find((u) => u.email === email) || users[0];
  const token = jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '24h' });
  res.json({
    token,
    user,
    companies,
    permissionsByCompany: computePermsForUser(user.id),
  });
});

app.get('/api/auth/me', (req, res) => {
  const auth = req.headers.authorization;
  let user = users[0];
  if (auth?.startsWith('Bearer ')) {
    try {
      const dec = jwt.verify(auth.slice(7), JWT_SECRET) as any;
      user = users.find((u) => u.id === dec.sub) || users[0];
    } catch {}
  }
  res.json({ user, companies, permissionsByCompany: computePermsForUser(user.id) });
});
app.post('/api/auth/switch-company', (_req, res) => res.json({ companies, permissionsByCompany: {} }));

// Masters (with full Create + Edit support)
app.get('/api/masters/units', (req, res) => {
  const list = units.filter((u) => u.companyId === cid(req) || u.companyId === 'comp-r11');
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 50, totalPages: 1 } });
});
app.post('/api/masters/units', (req, res) => {
  const created = { id: `unit-${Date.now()}`, companyId: cid(req), isActive: true, conversionToBase: 1, ...req.body };
  units.unshift(created);
  res.status(201).json({ data: created });
});
app.get('/api/masters/materials', (req, res) => {
  const list = materials.filter((m) => m.companyId === cid(req) && matchSearch(req.query.search, m.code, m.name, m.category));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/masters/materials', (req, res) => {
  const u = units.find((x) => x.id === req.body.unitId) || units[0];
  const created = { id: `mat-${Date.now()}`, companyId: cid(req), unit: u, currentStock: 0, minStock: 100, gstPercent: 5, isActive: true, ...req.body };
  materials.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/masters/materials/:id', (req, res) => {
  const idx = materials.findIndex((m) => m.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Material not found' }); return; }
  const u = req.body.unitId ? (units.find((x) => x.id === req.body.unitId) || materials[idx].unit) : materials[idx].unit;
  materials[idx] = { ...materials[idx], ...req.body, unit: u };
  res.json({ data: materials[idx] });
});
app.get('/api/masters/vendors', (req, res) => {
  const list = vendors.filter((v) => v.companyId === cid(req));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/masters/vendors', (req, res) => {
  const created = { id: `v-${Date.now()}`, companyId: cid(req), creditDays: 30, openingBalance: 0, isActive: true, ...req.body };
  vendors.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/masters/vendors/:id', (req, res) => {
  const idx = vendors.findIndex((v) => v.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Vendor not found' }); return; }
  vendors[idx] = { ...vendors[idx], ...req.body };
  res.json({ data: vendors[idx] });
});
app.get('/api/masters/clients', (req, res) => {
  const list = clients.filter((c) => c.companyId === cid(req));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/masters/clients', (req, res) => {
  const created = { id: `c-${Date.now()}`, companyId: cid(req), creditLimit: 2500000, openingBalance: 0, isActive: true, ...req.body };
  clients.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/masters/clients/:id', (req, res) => {
  const idx = clients.findIndex((c) => c.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Client not found' }); return; }
  clients[idx] = { ...clients[idx], ...req.body };
  res.json({ data: clients[idx] });
});
app.get('/api/masters/transporters', (req, res) => {
  const list = transporters.filter((t) => t.companyId === cid(req));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/masters/transporters', (req, res) => {
  const created = { id: `t-${Date.now()}`, companyId: cid(req), tdsPercent: 1, openingBalance: 0, isActive: true, ...req.body };
  transporters.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/masters/transporters/:id', (req, res) => {
  const idx = transporters.findIndex((t) => t.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Transporter not found' }); return; }
  transporters[idx] = { ...transporters[idx], ...req.body };
  res.json({ data: transporters[idx] });
});
app.get('/api/masters/vehicles', (req, res) => {
  const list = vehicles.filter((v) => v.companyId === cid(req));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/masters/vehicles', (req, res) => {
  const trn = transporters.find((t) => t.id === req.body.transporterId) || null;
  const created = { id: `veh-${Date.now()}`, companyId: cid(req), transporter: trn, isActive: true, ...req.body };
  vehicles.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/masters/vehicles/:id', (req, res) => {
  const idx = vehicles.findIndex((v) => v.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Vehicle not found' }); return; }
  const trn = req.body.transporterId !== undefined
    ? (transporters.find((t) => t.id === req.body.transporterId) || null)
    : vehicles[idx].transporter;
  vehicles[idx] = { ...vehicles[idx], ...req.body, transporter: trn };
  res.json({ data: vehicles[idx] });
});

// POs & SOs (with Company selection, Multi-Item support, Search/Filter & Real PDFs)
app.get('/api/purchase-orders', (req, res) => {
  const mode = req.query.procurementMode;
  const list = purchaseOrders.filter(
    (p) =>
      p.companyId === cid(req) &&
      (!mode || mode === 'ALL' || p.procurementMode === mode) &&
      matchSearch(req.query.search, p.docNumber, p.vendor?.name)
  );
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/purchase-orders', (req, res) => {
  const targetCompanyId = req.body.companyId || cid(req);
  const comp = companies.find((c) => c.id === targetCompanyId) || companies[0];
  const vendor = vendors.find((v) => v.id === req.body.vendorId) || vendors[0];
  const transporter = transporters.find((t) => t.id === req.body.transporterId) || null;

  let subtotal = 0;
  let gstAmount = 0;
  const builtItems = (req.body.items || []).map((it: any) => {
    const mat = materials.find((m) => m.id === it.materialId) || materials[0];
    const unit = units.find((u) => u.id === it.unitId) || mat.unit || units[0];
    const base = Number(it.qty || 0) * Number(it.rate || 0);
    const gst = (base * Number(it.gstPercent || 5)) / 100;
    subtotal += base;
    gstAmount += gst;
    return { material: mat, unit, qty: Number(it.qty), rate: Number(it.rate), gstPercent: Number(it.gstPercent || 5), lineTotal: base + gst };
  });

  const freightEstimate = Number(req.body.freightEstimate || 0);
  const count = purchaseOrders.filter((p) => p.companyId === targetCompanyId).length + 1;
  const created = {
    id: `po-${Date.now()}`,
    docNumber: `${comp.code}/2026-27/PO/${String(count).padStart(4, '0')}`,
    companyId: targetCompanyId,
    company: comp,
    branch: comp.branches[0],
    procurementMode: req.body.procurementMode,
    vendorId: vendor.id,
    vendor,
    transporterId: transporter?.id || null,
    transporter,
    orderDate: req.body.orderDate,
    vendorAddress: req.body.vendorAddress || vendor.address || '',
    deliveryLocation: req.body.deliveryLocation || '',
    paymentTerms: req.body.paymentTerms || '30 Days Net',
    billingTerms: req.body.billingTerms || 'GST Extra as applicable',
    isInactive: false,
    supersededByDocNo: null as string | null,
    subtotal,
    gstAmount,
    freightEstimate,
    totalAmount: subtotal + gstAmount + freightEstimate,
    approvalStatus: 'PENDING_APPROVAL',
    status: 'PENDING_APPROVAL',
    items: builtItems,
  };
  purchaseOrders.unshift(created);

  // Auto-inactivate previous active PO(s) for the same vendor & notify team
  for (const oldPo of purchaseOrders) {
    if (
      oldPo.id !== created.id &&
      oldPo.companyId === targetCompanyId &&
      oldPo.vendorId === vendor.id &&
      !oldPo.isInactive &&
      !['CANCELLED', 'COMPLETED', 'SUPERSEDED'].includes(oldPo.status)
    ) {
      oldPo.isInactive = true;
      oldPo.status = 'SUPERSEDED';
      oldPo.supersededByDocNo = created.docNumber;
      notifications.unshift({
        id: `n-${Date.now()}-${Math.random()}`,
        companyId: targetCompanyId,
        title: `Previous PO ${oldPo.docNumber} Marked Inactive`,
        message: `New PO ${created.docNumber} issued for ${vendor.name}. Previous PO ${oldPo.docNumber} is now INACTIVE.`,
        isRead: false,
      });
    }
  }

  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: targetCompanyId, createdAt: new Date().toISOString(), user: users[0], entityType: 'PurchaseOrder', entityId: created.id, action: 'CREATE' });
  res.status(201).json({ data: created });
});
app.patch('/api/purchase-orders/:id/amend-price', (req, res) => {
  const po = purchaseOrders.find((p) => p.id === req.params.id);
  if (!po) { res.status(404).json({ error: 'PO not found' }); return; }
  let subtotal = 0;
  let gstAmount = 0;
  (po.items || []).forEach((it: any, idx: number) => {
    const newRate = req.body.rates?.[idx] !== undefined ? Number(req.body.rates[idx]) : Number(it.rate);
    it.rate = newRate;
    const base = Number(it.qty) * newRate;
    const gst = (base * Number(it.gstPercent || 5)) / 100;
    it.lineTotal = base + gst;
    subtotal += base;
    gstAmount += gst;
  });
  po.subtotal = subtotal;
  po.gstAmount = gstAmount;
  po.totalAmount = subtotal + gstAmount + Number(po.freightEstimate || 0);
  notifications.unshift({
    id: `n-${Date.now()}`,
    companyId: po.companyId,
    title: `PO ${po.docNumber} Price Amended`,
    message: `Purchase rate amended for ${po.vendor?.name}. New Total: ₹${po.totalAmount.toLocaleString('en-IN')}.`,
    isRead: false,
  });
  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: po.companyId, createdAt: new Date().toISOString(), user: users[0], entityType: 'PurchaseOrder', entityId: po.id, action: 'AMEND_PRICE' });
  res.json({ data: po });
});
app.patch('/api/purchase-orders/:id/approval', (req, res) => {
  const po = purchaseOrders.find((p) => p.id === req.params.id);
  if (po) {
    po.approvalStatus = req.body.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    po.status = po.approvalStatus;
  }
  res.json({ data: po });
});
app.get('/api/purchase-orders/:id/pdf', (req, res) => {
  const po = purchaseOrders.find((p) => p.id === req.params.id);
  if (!po) { res.status(404).send('PO not found'); return; }
  sendPurchaseOrderPdf(res, po);
});
app.get('/api/purchase-orders/export/excel', async (_req, res) => {
  await sendExcelWorkbook(res, 'purchase-orders.xlsx', 'POs', [{ header: 'PO No', key: 'docNumber', width: 22 }, { header: 'Total', key: 'totalAmount', width: 15 }], purchaseOrders);
});

app.get('/api/sales-orders', (req, res) => {
  const list = salesOrders.filter((s) => s.companyId === cid(req) && matchSearch(req.query.search, s.docNumber, s.client?.name, s.siteAddress));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/sales-orders', (req, res) => {
  const targetCompanyId = req.body.companyId || cid(req);
  const comp = companies.find((c) => c.id === targetCompanyId) || companies[0];
  const client = clients.find((c) => c.id === req.body.clientId) || clients[0];

  let subtotal = 0;
  let gstAmount = 0;
  const builtItems = (req.body.items || []).map((it: any) => {
    const mat = materials.find((m) => m.id === it.materialId) || materials[0];
    const unit = units.find((u) => u.id === it.unitId) || mat.unit || units[0];
    const base = Number(it.qty || 0) * Number(it.rate || 0);
    const gst = (base * Number(it.gstPercent || 5)) / 100;
    subtotal += base;
    gstAmount += gst;
    return { material: mat, unit, qty: Number(it.qty), rate: Number(it.rate), gstPercent: Number(it.gstPercent || 5), lineTotal: base + gst };
  });

  const count = salesOrders.filter((s) => s.companyId === targetCompanyId).length + 1;
  const created = {
    id: `so-${Date.now()}`,
    docNumber: `${comp.code}/2026-27/SO/${String(count).padStart(4, '0')}`,
    companyId: targetCompanyId,
    company: comp,
    branch: comp.branches[0],
    clientId: client.id,
    client,
    siteAddress: req.body.siteAddress,
    orderDate: req.body.orderDate,
    expiryDate: req.body.expiryDate || null,
    salesPerson: req.body.salesPerson || 'Amitabh Verma',
    isInactive: false,
    supersededByDocNo: null as string | null,
    paymentTerms: req.body.paymentTerms || '30 Days Net',
    billingTerms: req.body.billingTerms || 'Tax Invoice on Delivery',
    subtotal,
    gstAmount,
    totalAmount: subtotal + gstAmount,
    approvalStatus: 'PENDING_APPROVAL',
    status: 'PENDING_APPROVAL',
    items: builtItems.map((it: any) => ({ ...it, dispatchedQty: 0, deliveredQty: 0 })),
  };
  salesOrders.unshift(created);

  // Auto-inactivate previous active SO(s) for the same client & notify team
  for (const oldSo of salesOrders) {
    if (
      oldSo.id !== created.id &&
      oldSo.companyId === targetCompanyId &&
      oldSo.clientId === client.id &&
      !oldSo.isInactive &&
      !['CANCELLED', 'COMPLETED', 'SUPERSEDED'].includes(oldSo.status)
    ) {
      oldSo.isInactive = true;
      oldSo.status = 'SUPERSEDED';
      oldSo.supersededByDocNo = created.docNumber;
      notifications.unshift({
        id: `n-${Date.now()}-${Math.random()}`,
        companyId: targetCompanyId,
        title: `Previous SO ${oldSo.docNumber} Marked Inactive`,
        message: `New SO ${created.docNumber} issued for ${client.name}. Previous SO ${oldSo.docNumber} is now INACTIVE.`,
        isRead: false,
      });
    }
  }

  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: targetCompanyId, createdAt: new Date().toISOString(), user: users[0], entityType: 'SalesOrder', entityId: created.id, action: 'CREATE' });
  res.status(201).json({ data: created });
});
app.patch('/api/sales-orders/:id/approval', (req, res) => {
  const so = salesOrders.find((s) => s.id === req.params.id);
  if (so) {
    so.approvalStatus = req.body.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    so.status = so.approvalStatus;
  }
  res.json({ data: so });
});
app.get('/api/sales-orders/:id/pdf', (req, res) => {
  const so = salesOrders.find((s) => s.id === req.params.id);
  if (!so) { res.status(404).send('SO not found'); return; }
  sendSalesOrderPdf(res, so);
});

// Logistics
app.get('/api/logistics/dashboard', (req, res) => {
  const c = cid(req);
  res.json({
    data: {
      ordersAwaitingPlanning: salesOrders.filter((s) => s.companyId === c && s.approvalStatus === 'APPROVED').length,
      vehicleRequired: dispatches.filter((d) => d.companyId === c && d.status === 'PENDING').length,
      vehicleAssigned: dispatches.filter((d) => d.companyId === c && ['PLANNED', 'ASSIGNED'].includes(d.status)).length,
      loadingPending: dispatches.filter((d) => d.companyId === c && ['AT_CRUSHER', 'LOADING'].includes(d.status)).length,
      inTransit: dispatches.filter((d) => d.companyId === c && d.status === 'IN_TRANSIT').length,
      delivered: dispatches.filter((d) => d.companyId === c && ['DELIVERED', 'COMPLETED'].includes(d.status)).length,
      unverifiedMaterialGrns: grns.filter((g) => g.companyId === c && g.grnType === 'MATERIAL' && g.verificationStatus === 'UNVERIFIED').length,
      unverifiedServiceGrns: grns.filter((g) => g.companyId === c && g.grnType === 'SERVICE' && g.verificationStatus === 'UNVERIFIED').length,
    },
  });
});
app.get('/api/logistics/plans', (req, res) => res.json({ data: logisticsPlans.filter((p) => p.companyId === cid(req)) }));
app.post('/api/logistics/plans', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const trn = transporters.find((t) => t.id === req.body.transporterId) || null;
  const created = {
    id: `lp-${Date.now()}`,
    docNumber: `${comp.code}/2026-27/LP/${String(logisticsPlans.length + 1).padStart(4, '0')}`,
    companyId: c,
    transporter: trn,
    estimatedFreight: Number(req.body.plannedQty || 0) * Number(req.body.freightRatePerMt || 0),
    ...req.body,
  };
  logisticsPlans.unshift(created);
  res.status(201).json({ data: created });
});
app.get('/api/logistics/dispatches', (req, res) => res.json({ data: dispatches.filter((d) => d.companyId === cid(req)) }));
app.post('/api/logistics/dispatches', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const regNo = (req.body.vehicleNo || 'MH-12-NEW').toUpperCase();
  const created = {
    id: `dsp-${Date.now()}`,
    docNumber: `${comp.code}/2026-27/DSP/${String(dispatches.length + 1).padStart(4, '0')}`,
    companyId: c,
    vehicleNo: regNo,
    vehicleType: req.body.vehicleType || 'Tipper',
    vehicle: { registrationNo: regNo, vehicleType: req.body.vehicleType || 'Tipper' },
    freightAmount: Number(req.body.loadedWeight || 0) * Number(req.body.freightRate || 0),
    loadingDocName: null,
    deliveryDocName: null,
    cycleCompleted: false,
    status: 'PLANNED',
    trackingHistory: [
      { status: 'PLANNED', at: new Date().toISOString(), note: `Vehicle ${regNo} planned with driver ${req.body.driverName}` },
    ],
    ...req.body,
  };
  dispatches.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/logistics/dispatches/:id', (req, res) => {
  const d = dispatches.find((x) => x.id === req.params.id);
  if (!d) { res.status(404).json({ error: 'Dispatch not found' }); return; }
  if ((req.body.status === 'DELIVERED' || req.body.status === 'COMPLETED') && !d.deliveryDocName) {
    res.status(400).json({
      error: 'Buyer receiving/delivery document upload nahi hua hai — jab tak khali & receiving upload nahi hogi, vehicle IN TRANSIT mein hi rahega.',
    });
    return;
  }
  if (req.body.status && req.body.status !== d.status) {
    d.status = req.body.status;
    d.trackingHistory = d.trackingHistory || [];
    d.trackingHistory.push({ status: req.body.status, at: new Date().toISOString(), note: `Status updated to ${req.body.status}` });
    if (req.body.status === 'DELIVERED' || req.body.status === 'COMPLETED') {
      d.cycleCompleted = true;
    }
  }
  res.json({ data: d });
});
app.post('/api/logistics/dispatches/:id/upload-doc', (req, res) => {
  const d = dispatches.find((x) => x.id === req.params.id);
  if (!d) { res.status(404).json({ error: 'Dispatch not found' }); return; }
  const docType = req.body?.docType || 'LOADING_DOC';
  d.trackingHistory = d.trackingHistory || [];
  if (docType === 'LOADING_DOC') {
    d.loadingDocName = req.body?.fileName || 'crusher-loading-slip.pdf';
    if (d.status === 'PLANNED' || d.status === 'PENDING' || d.status === 'ASSIGNED') {
      d.status = 'IN_TRANSIT';
    }
    d.trackingHistory.push({ status: d.status, at: new Date().toISOString(), note: `Loading Doc uploaded (${d.loadingDocName}) — Vehicle In Transit` });
  } else if (docType === 'DELIVERY_DOC') {
    d.deliveryDocName = req.body?.fileName || 'buyer-delivery-challan.pdf';
    d.status = 'DELIVERED';
    d.cycleCompleted = true;
    d.trackingHistory.push({ status: 'DELIVERED', at: new Date().toISOString(), note: `Buyer Receiving Doc uploaded (${d.deliveryDocName}) — Cycle Delivered` });
  } else {
    d.weighbridgeSlipName = req.body?.fileName || 'weighbridge-slip.pdf';
    d.trackingHistory.push({ status: d.status, at: new Date().toISOString(), note: `Weighbridge Slip uploaded (${d.weighbridgeSlipName})` });
  }
  res.status(201).json({ data: d });
});

// GRNs + Full End-to-End Verification Flow
app.get('/api/grns', (req, res) => {
  const vs = req.query.verificationStatus;
  const gt = req.query.grnType;
  const list = grns.filter(
    (g) =>
      g.companyId === cid(req) &&
      (!vs || vs === 'ALL' || g.verificationStatus === vs) &&
      (!gt || gt === 'ALL' || g.grnType === gt) &&
      matchSearch(req.query.search, g.docNumber, g.challanNo, g.vendor?.name, g.transporter?.name, g.client?.name)
  );
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 20, totalPages: 1 } });
});
app.post('/api/grns', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const wbNet = Math.max(0, Number(req.body.weighbridgeGross || 0) - Number(req.body.weighbridgeTare || 0));
  const challanQty = Number(req.body.challanQty || 0);
  const rate = Number(req.body.items?.[0]?.rate || 0);
  const matAmt = wbNet * rate;
  const gstAmt = (matAmt * 5) / 100;
  const created = {
    id: `grn-${Date.now()}`,
    docNumber: `${comp.code}/2026-27/${req.body.grnType === 'SERVICE' ? 'SGRN' : 'GRN'}/${String(grns.length + 1).padStart(4, '0')}`,
    companyId: c,
    company: comp,
    branch: comp.branches[0],
    vendor: vendors.find((v) => v.id === req.body.vendorId) || null,
    transporter: transporters.find((t) => t.id === req.body.transporterId) || null,
    client: clients.find((cl) => cl.id === req.body.clientId) || null,
    verificationStatus: 'UNVERIFIED',
    weighbridgeNet: wbNet,
    shortageQty: Math.max(0, challanQty - wbNet),
    excessQty: Math.max(0, wbNet - challanQty),
    materialAmount: matAmt,
    gstAmount: gstAmt,
    netPayableAmount: Number(req.body.freightAmount || 0) + matAmt + gstAmt - Number(req.body.deductionAmount || 0),
    paidAmount: 0,
    isPaymentHeld: false,
    heldAmount: 0,
    holdReason: '',
    billChecked: false,
    crusherName: req.body.crusherName || vendors.find((v) => v.id === req.body.vendorId)?.name || '',
    ...req.body,
  };
  grns.unshift(created);
  notifications.unshift({
    id: `n-${Date.now()}`,
    companyId: c,
    title: `New Unverified GRN ${created.docNumber}`,
    message: `GRN sent to Accounts Pending Bill queue (${created.crusherName || 'Transporter'}) for ₹${created.netPayableAmount.toLocaleString('en-IN')}.`,
    isRead: false,
  });
  res.status(201).json({ data: created });
});
app.post('/api/grns/:id/verify', (req, res) => {
  const g = grns.find((x) => x.id === req.params.id);
  if (g && g.verificationStatus !== 'VERIFIED') {
    g.verificationStatus = 'VERIFIED';
    g.billChecked = true;
    if (g.vendorId && g.procurementMode === 'DIRECT_CRUSHER') {
      ledgerEntries.push({
        id: `le-${Date.now()}-v`, companyId: g.companyId, partyType: 'VENDOR', partyId: g.vendorId,
        referenceDocNo: g.docNumber, direction: 'CREDIT', amount: g.materialAmount + g.gstAmount, entryDate: g.grnDate, description: `Material against ${g.docNumber}`,
      });
    }
    if (g.transporterId) {
      const amt = g.procurementMode === 'TRANSPORTER_SOURCED' ? g.netPayableAmount : g.freightAmount;
      ledgerEntries.push({
        id: `le-${Date.now()}-t`, companyId: g.companyId, partyType: 'TRANSPORTER', partyId: g.transporterId,
        referenceDocNo: g.docNumber, direction: 'CREDIT', amount: amt, entryDate: g.grnDate, description: `Supply/Freight against ${g.docNumber}`,
      });
    }
    if (g.clientId && g.clientBillAmount > 0) {
      ledgerEntries.push({
        id: `le-${Date.now()}-c`, companyId: g.companyId, partyType: 'CLIENT', partyId: g.clientId,
        referenceDocNo: g.docNumber, direction: 'DEBIT', amount: g.clientBillAmount, entryDate: g.grnDate, description: `Billed against ${g.docNumber}`,
      });
    }
    if (g.shortageQty > 0 || g.deductionAmount > 0) {
      reconciliations.unshift({ id: `rec-${Date.now()}`, companyId: g.companyId, grn: g, challanQty: g.challanQty, weighbridgeQty: g.weighbridgeNet, varianceQty: -g.shortageQty, deductionAmount: g.deductionAmount, status: 'OPEN' });
    }
    auditLogs.unshift({ id: `al-${Date.now()}`, companyId: g.companyId, createdAt: new Date().toISOString(), user: users[0], entityType: 'GRN', entityId: g.id, action: 'VERIFY' });
  }
  res.json({ data: g });
});
app.get('/api/grns/:id/pdf', (req, res) => {
  const g = grns.find((x) => x.id === req.params.id);
  if (!g) { res.status(404).send('GRN not found'); return; }
  sendGrnPdf(res, g);
});
app.post('/api/grns/:id/dispute', (req, res) => {
  const g = grns.find((x) => x.id === req.params.id);
  if (g) g.verificationStatus = 'DISPUTED';
  res.json({ data: g });
});
app.post('/api/logistics/dispatches/:id/weighbridge-slip', (_req, res) => {
  res.status(201).json({ data: { id: `att-${Date.now()}`, originalName: 'weighbridge-slip.pdf' } });
});

// Accounting (Computed live from ledgerEntries)
app.get('/api/accounting/balances', (req, res) => {
  const c = cid(req);
  const compEntries = ledgerEntries.filter((e) => e.companyId === c);
  const buildParty = (partyType: string, list: any[]) =>
    list.map((p) => {
      const pEntries = compEntries.filter((e) => e.partyType === partyType && e.partyId === p.id);
      const debit = pEntries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + Number(e.amount), 0);
      const credit = pEntries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + Number(e.amount), 0);
      const netBalance = partyType === 'CLIENT' ? debit - credit : credit - debit;
      return { partyType, partyId: p.id, code: p.code, name: p.name, totalDebit: debit, totalCredit: credit, netBalance, aging: { b0_30: netBalance, b31_60: 0, b61_90: 0, b90Plus: 0 } };
    });

  res.json({
    data: {
      receivables: buildParty('CLIENT', clients.filter((x) => x.companyId === c)),
      payables: [
        ...buildParty('VENDOR', vendors.filter((x) => x.companyId === c)),
        ...buildParty('TRANSPORTER', transporters.filter((x) => x.companyId === c)),
      ],
    },
  });
});
// Party Ledger & Party Ledger PDF
app.get('/api/accounting/ledger', (req, res) => {
  const c = cid(req);
  const partyType = req.query.partyType as string | undefined;
  const partyId = req.query.partyId as string | undefined;
  const list = ledgerEntries.filter(
    (e) =>
      e.companyId === c &&
      (!partyType || partyType === 'ALL' || e.partyType === partyType) &&
      (!partyId || partyId === 'ALL' || e.partyId === partyId)
  );
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 100, totalPages: 1 } });
});

app.get('/api/accounting/ledger/pdf', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const partyType = (req.query.partyType as string) || 'CLIENT';
  const partyId = req.query.partyId as string | undefined;
  const entries = ledgerEntries.filter(
    (e) => e.companyId === c && (!partyType || partyType === 'ALL' || e.partyType === partyType) && (!partyId || partyId === 'ALL' || e.partyId === partyId)
  );
  const allParties = [...clients, ...vendors, ...transporters];
  const party = allParties.find((p) => p.id === partyId);
  const totalDebit = entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + Number(e.amount), 0);
  const totalCredit = entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + Number(e.amount), 0);
  const closingBalance = partyType === 'CLIENT' ? totalDebit - totalCredit : totalCredit - totalDebit;
  sendPartyLedgerPdf(res, {
    company: comp,
    partyName: party?.name || 'All Parties',
    partyType,
    totalDebit,
    totalCredit,
    closingBalance,
    entries,
  });
});

app.get('/api/accounting/payments', (req, res) => res.json({ data: payments.filter((p) => p.companyId === cid(req)) }));
app.post('/api/accounting/payments', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const docNumber = `${comp.code}/2026-27/PAY/${String(payments.length + 1).padStart(4, '0')}`;
  const partyList = req.body.partyType === 'CLIENT' ? clients : req.body.partyType === 'VENDOR' ? vendors : transporters;
  const party = partyList.find((p) => p.id === req.body.partyId);
  const created = {
    id: `pay-${Date.now()}`,
    docNumber,
    companyId: c,
    company: comp,
    partyName: party?.name || req.body.partyId,
    netAmount: Number(req.body.amount) - Number(req.body.tdsAmount || 0),
    ...req.body,
  };
  payments.unshift(created);
  ledgerEntries.push({
    id: `le-${Date.now()}`, companyId: c, partyType: req.body.partyType, partyId: req.body.partyId,
    referenceDocNo: docNumber, direction: req.body.paymentType === 'RECEIPT' ? 'CREDIT' : 'DEBIT',
    amount: Number(req.body.amount), entryDate: req.body.paymentDate, description: `${req.body.paymentType} (${req.body.paymentMode})`,
  });
  res.status(201).json({ data: created });
});

// FIFO Vendor / Transporter Payment Settlement
app.post('/api/accounting/payments/fifo', (req, res) => {
  const c = cid(req);
  const comp = companies.find((x) => x.id === c) || companies[0];
  const { partyType, partyId, amount, paymentMode, paymentDate, tdsAmount = 0, referenceNo, remarks } = req.body;
  let remaining = Number(amount || 0);

  // Oldest VERIFIED & un-held GRNs first (FIFO)
  const eligibleGrns = grns
    .filter(
      (g) =>
        g.companyId === c &&
        g.verificationStatus === 'VERIFIED' &&
        !g.isPaymentHeld &&
        ((partyType === 'VENDOR' && g.vendorId === partyId) || (partyType === 'TRANSPORTER' && g.transporterId === partyId)) &&
        Number(g.netPayableAmount) - Number(g.paidAmount || 0) > 0
    )
    .sort((a, b) => new Date(a.grnDate).getTime() - new Date(b.grnDate).getTime());

  const fifoAllocations: any[] = [];
  for (const g of eligibleGrns) {
    if (remaining <= 0) break;
    const due = Number(g.netPayableAmount) - Number(g.paidAmount || 0);
    const settle = Math.min(remaining, due);
    g.paidAmount = Number(g.paidAmount || 0) + settle;
    remaining -= settle;
    fifoAllocations.push({ grnId: g.id, docNumber: g.docNumber, date: g.grnDate, settledAmount: settle });
  }

  const partyList = partyType === 'VENDOR' ? vendors : transporters;
  const party = partyList.find((p) => p.id === partyId);
  const docNumber = `${comp.code}/2026-27/PAY/${String(payments.length + 1).padStart(4, '0')}`;
  const created = {
    id: `pay-${Date.now()}`,
    docNumber,
    companyId: c,
    company: comp,
    paymentType: 'PAYMENT',
    partyType,
    partyId,
    partyName: party?.name || partyId,
    paymentMode: paymentMode || 'NEFT',
    paymentDate,
    amount: Number(amount),
    tdsAmount: Number(tdsAmount),
    netAmount: Number(amount) - Number(tdsAmount),
    isFifo: true,
    fifoAllocations,
    referenceNo,
    remarks,
  };
  payments.unshift(created);
  ledgerEntries.push({
    id: `le-${Date.now()}`, companyId: c, partyType, partyId, referenceDocNo: docNumber,
    direction: 'DEBIT', amount: Number(amount), entryDate: paymentDate,
    description: `FIFO Payment (${fifoAllocations.length} GRNs settled)`,
  });
  res.status(201).json({ data: created });
});

// Hold / Release Payment on GRN (Restricted Access)
app.post('/api/accounting/grns/:id/hold', (req, res) => {
  const g = grns.find((x) => x.id === req.params.id);
  if (!g) { res.status(404).json({ error: 'GRN not found' }); return; }
  g.isPaymentHeld = Boolean(req.body.hold);
  g.heldAmount = g.isPaymentHeld ? Number(req.body.heldAmount || g.netPayableAmount) : 0;
  g.holdReason = g.isPaymentHeld ? (req.body.reason || 'Payment held by authorized user') : '';
  auditLogs.unshift({
    id: `al-${Date.now()}`, companyId: g.companyId, createdAt: new Date().toISOString(),
    user: users[0], entityType: 'GRN', entityId: g.id, action: g.isPaymentHeld ? 'HOLD_PAYMENT' : 'RELEASE_HOLD',
  });
  res.json({ data: g });
});

// Payment Advice PDF
app.get('/api/accounting/payments/:id/advice.pdf', (req, res) => {
  const p = payments.find((x) => x.id === req.params.id);
  if (!p) { res.status(404).send('Payment not found'); return; }
  sendPaymentAdvicePdf(res, p);
});
app.get('/api/accounting/follow-ups', (req, res) => res.json({ data: followUps.filter((f) => f.companyId === cid(req)) }));
app.post('/api/accounting/follow-ups', (req, res) => {
  const created = { id: `fu-${Date.now()}`, companyId: cid(req), status: 'OPEN', ...req.body };
  followUps.unshift(created);
  res.status(201).json({ data: created });
});
app.patch('/api/accounting/follow-ups/:id', (req, res) => {
  const idx = followUps.findIndex((f) => f.id === req.params.id);
  if (idx !== -1) followUps[idx] = { ...followUps[idx], ...req.body };
  res.json({ data: followUps[idx] });
});
app.get('/api/accounting/reconciliations', (req, res) => res.json({ data: reconciliations.filter((r) => r.companyId === cid(req)) }));
app.patch('/api/accounting/reconciliations/:id/resolve', (req, res) => {
  const idx = reconciliations.findIndex((r) => r.id === req.params.id);
  if (idx !== -1) reconciliations[idx] = { ...reconciliations[idx], status: 'RESOLVED', resolutionNotes: req.body.resolutionNotes };
  res.json({ data: reconciliations[idx] });
});

// Transfers
app.get('/api/transfers', (_req, res) => res.json({ data: transfers }));
app.post('/api/transfers', (req, res) => {
  const toComp = companies.find((c) => c.id === req.body.toCompanyId) || companies[1];
  const created = {
    id: `ict-${Date.now()}`,
    docNumber: `R11/2026-27/ICT/${String(transfers.length + 1).padStart(4, '0')}`,
    fromCompany: companies[0],
    fromBranch: companies[0].branches[0],
    toCompany: toComp,
    toBranch: toComp.branches[0],
    status: 'PENDING_APPROVAL',
    ...req.body,
  };
  transfers.unshift(created);
  res.status(201).json({ data: created });
});
app.post('/api/transfers/:id/approve', (req, res) => {
  const t = transfers.find((x) => x.id === req.params.id);
  if (t) t.status = 'COMPLETED';
  res.json({ data: t });
});

// Reports & Notifications (Live computed from arrays)
app.get('/api/reports/dashboard', (req, res) => {
  const c = cid(req);
  const compSales = salesOrders.filter((s) => s.companyId === c);
  const compPos = purchaseOrders.filter((p) => p.companyId === c);
  const compDispatches = dispatches.filter((d) => d.companyId === c);
  const compGrns = grns.filter((g) => g.companyId === c);
  const compMats = materials.filter((m) => m.companyId === c);
  const compEntries = ledgerEntries.filter((e) => e.companyId === c);

  const totalSales = compSales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
  const totalPurchases = compPos.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
  const receivables = compEntries.filter((e) => e.partyType === 'CLIENT').reduce((s, e) => s + (e.direction === 'DEBIT' ? Number(e.amount) : -Number(e.amount)), 0);
  const payables = compEntries.filter((e) => e.partyType !== 'CLIENT').reduce((s, e) => s + (e.direction === 'CREDIT' ? Number(e.amount) : -Number(e.amount)), 0);

  res.json({
    data: {
      kpis: {
        totalSales,
        totalPurchases,
        grossMargin: totalSales - totalPurchases,
        salesOrderCount: compSales.length,
        purchaseOrderCount: compPos.length,
        pendingApprovals: compSales.filter((s) => s.approvalStatus === 'PENDING_APPROVAL').length + compPos.filter((p) => p.approvalStatus === 'PENDING_APPROVAL').length,
        unverifiedGrns: compGrns.filter((g) => g.grnType === 'MATERIAL' && g.verificationStatus === 'UNVERIFIED').length,
        unverifiedServiceGrns: compGrns.filter((g) => g.grnType === 'SERVICE' && g.verificationStatus === 'UNVERIFIED').length,
        activeDispatches: compDispatches.filter((d) => d.status !== 'COMPLETED').length,
        receivablesOutstanding: receivables,
        payablesOutstanding: payables,
        lowStockCount: compMats.filter((m) => m.currentStock <= m.minStock).length,
      },
      lowStockMaterials: compMats.filter((m) => m.currentStock <= m.minStock),
      recentDispatches: compDispatches,
      notifications: notifications.filter((n) => n.companyId === c),
    },
  });
});

app.get('/api/reports/consolidated', (_req, res) => {
  res.json({
    data: companies.map((c) => {
      const ts = salesOrders.filter((s) => s.companyId === c.id).reduce((sum, x) => sum + Number(x.totalAmount || 0), 0);
      const tp = purchaseOrders.filter((p) => p.companyId === c.id).reduce((sum, x) => sum + Number(x.totalAmount || 0), 0);
      return { companyId: c.id, code: c.code, name: c.name, totalSales: ts, totalPurchases: tp, grossMargin: ts - tp };
    }),
  });
});

app.get('/api/reports/profitability', (_req, res) => {
  res.json({
    data: {
      DIRECT_CRUSHER: { count: 1, materialCost: 12240, freightCost: 3240, deductions: 272, netPayable: 15820, billedToClient: 17388, margin: 1568 },
      TRANSPORTER_SOURCED: { count: 1, materialCost: 18352, freightCost: 4200, deductions: 0, netPayable: 23469.6, billedToClient: 26560.8, margin: 3091.2 },
      OTHER_SUPPLIER: { count: 0, materialCost: 0, freightCost: 0, deductions: 0, netPayable: 0, billedToClient: 0, margin: 0 },
    },
  });
});

// Comprehensive Purchase, Sales & Management Analytics Reports
app.get('/api/reports/analytics', (req, res) => {
  const c = cid(req);
  const compPos = purchaseOrders.filter((p) => p.companyId === c);
  const compSos = salesOrders.filter((s) => s.companyId === c);
  const compGrns = grns.filter((g) => g.companyId === c);
  const compDispatches = dispatches.filter((d) => d.companyId === c);
  const compPayments = payments.filter((p) => p.companyId === c);
  const compEntries = ledgerEntries.filter((e) => e.companyId === c);

  // 1. Purchase Analytics
  const activePos = compPos.filter((p) => !p.isInactive && p.status !== 'CANCELLED');
  const inactivePos = compPos.filter((p) => p.isInactive || p.status === 'SUPERSEDED');

  const vendorAgg = new Map<string, { name: string; count: number; totalAmount: number }>();
  const itemAgg = new Map<string, { name: string; unit: string; qty: number; totalValue: number; rateSum: number; rateCount: number }>();
  for (const po of compPos) {
    const vName = po.vendor?.name || 'Unknown';
    const vCur = vendorAgg.get(vName) || { name: vName, count: 0, totalAmount: 0 };
    vCur.count += 1;
    vCur.totalAmount += Number(po.totalAmount || 0);
    vendorAgg.set(vName, vCur);

    for (const it of po.items || []) {
      const mName = it.material?.name || 'Material';
      const iCur = itemAgg.get(mName) || { name: mName, unit: it.unit?.code || 'MT', qty: 0, totalValue: 0, rateSum: 0, rateCount: 0 };
      iCur.qty += Number(it.qty || 0);
      iCur.totalValue += Number(it.lineTotal || 0);
      iCur.rateSum += Number(it.rate || 0);
      iCur.rateCount += 1;
      itemAgg.set(mName, iCur);
    }
  }
  const topVendors = Array.from(vendorAgg.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  const topItems = Array.from(itemAgg.values()).map((x) => ({
    ...x,
    avgPurchasePrice: x.rateCount ? Number((x.rateSum / x.rateCount).toFixed(2)) : 0,
  })).sort((a, b) => b.totalValue - a.totalValue);

  const poBillRates = compGrns.map((g) => ({
    grnNo: g.docNumber,
    vendor: g.vendor?.name || g.transporter?.name || '-',
    material: g.items?.[0]?.material?.name || 'Material',
    poRate: Number(g.items?.[0]?.material?.defaultPurchaseRate || g.items?.[0]?.rate || 0),
    billedRate: Number(g.items?.[0]?.rate || 0),
    netPayable: Number(g.netPayableAmount || 0),
  }));

  // 2. Sales Analytics
  const inactiveSos = compSos.filter((s) => s.isInactive || s.status === 'SUPERSEDED' || (s.expiryDate && new Date(s.expiryDate) < new Date()));
  const pendingSos = compSos.filter((s) => {
    const ord = (s.items || []).reduce((acc: number, it: any) => acc + Number(it.qty || 0), 0);
    const del = (s.items || []).reduce((acc: number, it: any) => acc + Number(it.deliveredQty || 0), 0);
    return !s.isInactive && ord > del;
  });

  const spAgg = new Map<string, { salesPerson: string; orderCount: number; totalValue: number }>();
  const clientAgg = new Map<string, { name: string; count: number; totalAmount: number }>();
  for (const so of compSos) {
    const sp = so.salesPerson || 'Unassigned';
    const spCur = spAgg.get(sp) || { salesPerson: sp, orderCount: 0, totalValue: 0 };
    spCur.orderCount += 1;
    spCur.totalValue += Number(so.totalAmount || 0);
    spAgg.set(sp, spCur);

    const clName = so.client?.name || 'Unknown';
    const clCur = clientAgg.get(clName) || { name: clName, count: 0, totalAmount: 0 };
    clCur.count += 1;
    clCur.totalAmount += Number(so.totalAmount || 0);
    clientAgg.set(clName, clCur);
  }

  const unbilledMaterialSos = pendingSos.map((so) => {
    const ord = (so.items || []).reduce((acc: number, it: any) => acc + Number(it.qty || 0), 0);
    const del = (so.items || []).reduce((acc: number, it: any) => acc + Number(it.deliveredQty || 0), 0);
    return {
      docNumber: so.docNumber,
      client: so.client?.name,
      orderDate: so.orderDate,
      expiryDate: so.expiryDate,
      orderedQty: ord,
      deliveredQty: del,
      unbilledQty: Math.max(0, ord - del),
      totalAmount: so.totalAmount,
    };
  });

  // 3. Management Reports
  const unverifiedGrnSummary = compGrns.filter((g) => g.verificationStatus === 'UNVERIFIED');
  const inTransitVehicles = compDispatches.filter((d) => ['PLANNED', 'ASSIGNED', 'LOADING', 'LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'].includes(d.status));
  const totalReceived = compPayments.filter((p) => p.paymentType === 'RECEIPT').reduce((s, p) => s + Number(p.amount || 0), 0);

  const qtyVariations = compGrns.map((g) => {
    const mat = g.items?.[0]?.material || materials[0];
    const allowedPct = Number(mat?.tolerancePercent ?? 2);
    const challan = Number(g.challanQty || 0);
    const wbNet = Number(g.weighbridgeNet || 0);
    const diff = wbNet - challan;
    const actualPct = challan > 0 ? Number(((diff / challan) * 100).toFixed(2)) : 0;
    const exceeded = Math.abs(actualPct) > allowedPct;
    return {
      grnNo: g.docNumber,
      grnDate: g.grnDate,
      material: mat?.name || 'Material',
      party: g.vendor?.name || g.transporter?.name || '-',
      challanQty: challan,
      weighbridgeNet: wbNet,
      diffQty: Number(diff.toFixed(3)),
      allowedPercent: allowedPct,
      actualPercent: actualPct,
      exceeded,
    };
  });

  const totalReceivable = compEntries.filter((e) => e.partyType === 'CLIENT').reduce((s, e) => s + (e.direction === 'DEBIT' ? Number(e.amount) : -Number(e.amount)), 0);
  const totalPayable = compEntries.filter((e) => e.partyType !== 'CLIENT').reduce((s, e) => s + (e.direction === 'CREDIT' ? Number(e.amount) : -Number(e.amount)), 0);

  res.json({
    data: {
      purchase: {
        activePos,
        inactivePos,
        topVendors,
        topItems,
        poBillRates,
      },
      sales: {
        totalSalesOrders: compSos.length,
        totalSalesValue: compSos.reduce((s, x) => s + Number(x.totalAmount || 0), 0),
        inactiveSos,
        pendingSos,
        salesPersonWise: Array.from(spAgg.values()),
        topClients: Array.from(clientAgg.values()).sort((a, b) => b.totalAmount - a.totalAmount),
        orderVsPo: {
          salesOrderValue: compSos.reduce((s, x) => s + Number(x.totalAmount || 0), 0),
          purchaseOrderValue: compPos.reduce((s, x) => s + Number(x.totalAmount || 0), 0),
          salesCount: compSos.length,
          purchaseCount: compPos.length,
        },
        unbilledMaterialSos,
      },
      management: {
        totalReceivable,
        totalPayable,
        totalReceived,
        unverifiedGrnSummary,
        inTransitVehicles,
        qtyVariations,
      },
    },
  });
});

app.get('/api/accounting/export/ledger.xlsx', async (req, res) => {
  const rows = ledgerEntries.filter((e) => e.companyId === cid(req));
  await sendExcelWorkbook(
    res,
    'party-ledger.xlsx',
    'Ledger',
    [
      { header: 'Date', key: 'entryDate', width: 14 },
      { header: 'Party Type', key: 'partyType', width: 14 },
      { header: 'Doc No', key: 'referenceDocNo', width: 22 },
      { header: 'Direction', key: 'direction', width: 10 },
      { header: 'Amount (INR)', key: 'amount', width: 16 },
      { header: 'Description', key: 'description', width: 35 },
    ],
    rows
  );
});

app.get('/api/reports/export/register.xlsx', async (req, res) => {
  const rows = grns.filter((g) => g.companyId === cid(req)).map((g) => ({
    docNumber: g.docNumber,
    grnDate: g.grnDate,
    grnType: g.grnType,
    mode: g.procurementMode,
    status: g.verificationStatus,
    wbNet: g.weighbridgeNet,
    payable: g.netPayableAmount,
  }));
  await sendExcelWorkbook(
    res,
    'raise11-grn-register.xlsx',
    'GRN Register',
    [
      { header: 'GRN No', key: 'docNumber', width: 22 },
      { header: 'Date', key: 'grnDate', width: 14 },
      { header: 'Type', key: 'grnType', width: 12 },
      { header: 'Mode', key: 'mode', width: 20 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'WB Net', key: 'wbNet', width: 12 },
      { header: 'Net Payable', key: 'payable', width: 16 },
    ],
    rows
  );
});

app.get('/api/reports/export/stock-ledger.xlsx', async (req, res) => {
  const rows = stockLedger.filter((s) => s.companyId === cid(req)).map((s) => ({
    date: s.movementDate,
    material: s.material?.name,
    type: s.movementType,
    ref: s.referenceDocNo,
    qtyIn: s.qtyIn,
    qtyOut: s.qtyOut,
    balance: s.balanceAfter,
  }));
  await sendExcelWorkbook(
    res,
    'raise11-stock-ledger.xlsx',
    'Stock Ledger',
    [
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Material', key: 'material', width: 26 },
      { header: 'Movement', key: 'type', width: 14 },
      { header: 'Ref Doc', key: 'ref', width: 22 },
      { header: 'In', key: 'qtyIn', width: 10 },
      { header: 'Out', key: 'qtyOut', width: 10 },
      { header: 'Balance', key: 'balance', width: 12 },
    ],
    rows
  );
});

app.get('/api/reports/stock-ledger', (req, res) => res.json({ data: stockLedger.filter((s) => s.companyId === cid(req)) }));
app.get('/api/reports/notifications', (req, res) => res.json({ data: notifications.filter((n) => n.companyId === cid(req)) }));
app.post('/api/reports/notifications/read-all', (_req, res) => {
  notifications.forEach((n) => (n.isRead = true));
  res.json({ ok: true });
});

// Admin — Roles, Module Permissions, Users & Companies
app.get('/api/admin/permissions', (_req, res) => res.json({ data: permissions }));

app.get('/api/admin/roles', (_req, res) => {
  const formatted = roles.map((r) => ({
    ...r,
    permissions: r.permissionIds.map((pid: string) => ({
      permissionId: pid,
      permission: permissions.find((p) => p.id === pid),
    })),
  }));
  res.json({ data: formatted });
});

app.post('/api/admin/roles', (req, res) => {
  const created = {
    id: `r-${Date.now()}`,
    code: (req.body.code || 'CUSTOM_ROLE').toUpperCase().replace(/\s+/g, '_'),
    name: req.body.name,
    permissionIds: req.body.permissionIds || [],
  };
  roles.push(created);
  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: cid(req), createdAt: new Date().toISOString(), user: users[0], entityType: 'Role', entityId: created.id, action: 'CREATE' });
  res.status(201).json({ data: created });
});

app.patch('/api/admin/roles/:id/permissions', (req, res) => {
  const role = roles.find((r) => r.id === req.params.id);
  if (!role) { res.status(404).json({ error: 'Role not found' }); return; }
  role.permissionIds = Array.isArray(req.body.permissionIds) ? req.body.permissionIds : [];
  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: cid(req), createdAt: new Date().toISOString(), user: users[0], entityType: 'Role', entityId: role.id, action: 'UPDATE_PERMISSIONS' });
  res.json({
    data: {
      ...role,
      permissions: role.permissionIds.map((pid: string) => ({
        permissionId: pid,
        permission: permissions.find((p) => p.id === pid),
      })),
    },
  });
});

app.get('/api/admin/users', (_req, res) => {
  res.json({
    data: users.map((u) => ({
      ...u,
      companyRoles: userCompanyRoles
        .filter((ucr) => ucr.userId === u.id)
        .map((ucr) => ({
          id: ucr.id,
          company: companies.find((c) => c.id === ucr.companyId),
          branch: companies.find((c) => c.id === ucr.companyId)?.branches.find((b) => b.id === ucr.branchId),
          role: roles.find((r) => r.id === ucr.roleId),
        })),
    })),
  });
});

app.post('/api/admin/users', (req, res) => {
  const created = {
    id: `u-${Date.now()}`,
    email: (req.body.email || '').toLowerCase(),
    name: req.body.name,
    phone: req.body.phone || '',
    isSuperAdmin: Boolean(req.body.isSuperAdmin),
    isActive: true,
    defaultCompanyId: req.body.companyId || 'comp-r11',
  };
  users.unshift(created);
  if (req.body.companyId && req.body.roleId) {
    userCompanyRoles.push({
      id: `ucr-${Date.now()}`,
      userId: created.id,
      companyId: req.body.companyId,
      branchId: req.body.branchId || null,
      roleId: req.body.roleId,
    });
  }
  auditLogs.unshift({ id: `al-${Date.now()}`, companyId: cid(req), createdAt: new Date().toISOString(), user: users[0], entityType: 'User', entityId: created.id, action: 'CREATE' });
  res.status(201).json({ data: created });
});

app.patch('/api/admin/users/:id', (req, res) => {
  const u = users.find((x) => x.id === req.params.id);
  if (!u) { res.status(404).json({ error: 'User not found' }); return; }
  Object.assign(u, req.body);
  res.json({ data: u });
});

app.post('/api/admin/users/:id/assign-role', (req, res) => {
  const { companyId, branchId, roleId } = req.body;
  const existingIdx = userCompanyRoles.findIndex((x) => x.userId === req.params.id && x.companyId === companyId);
  if (existingIdx !== -1) {
    userCompanyRoles[existingIdx].roleId = roleId;
    userCompanyRoles[existingIdx].branchId = branchId || null;
  } else {
    userCompanyRoles.push({ id: `ucr-${Date.now()}`, userId: req.params.id, companyId, branchId: branchId || null, roleId });
  }
  auditLogs.unshift({ id: `al-${Date.now()}`, companyId, createdAt: new Date().toISOString(), user: users[0], entityType: 'UserCompanyRole', entityId: req.params.id, action: 'ASSIGN_ROLE' });
  res.json({ ok: true });
});

app.get('/api/admin/companies', (_req, res) => res.json({ data: companies }));
app.post('/api/admin/companies', (req, res) => {
  const newId = `comp-${Date.now()}`;
  const created = {
    id: newId,
    code: (req.body.code || 'NEW').toUpperCase(),
    name: req.body.name,
    legalName: req.body.legalName || req.body.name,
    gstin: req.body.gstin || '',
    city: req.body.city || '',
    state: req.body.state || '',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    isActive: true,
    branches: [{ id: `br-${Date.now()}`, companyId: newId, code: (req.body.branchCode || 'HO').toUpperCase(), name: req.body.branchName || 'Head Office', isActive: true }],
    financialYears: [{ id: `fy-${Date.now()}`, companyId: newId, code: req.body.fyCode || '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isActive: true, isClosed: false }],
  };
  companies.push(created);
  res.status(201).json({ data: created });
});
app.get('/api/admin/audit-logs', (req, res) => {
  const list = auditLogs.filter((a) => a.companyId === cid(req));
  res.json({ data: list, meta: { total: list.length, page: 1, limit: 30, totalPages: 1 } });
});

// Serve bundled React frontend
const distDir = path.resolve(process.cwd(), '../frontend/dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`RAISE 11 ERP (Dummy Data Demo) running at http://localhost:${PORT}`);
});
