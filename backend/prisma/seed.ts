import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PERMISSIONS = [
  { code: 'masters:read', module: 'Masters', action: 'read', description: 'View masters' },
  { code: 'masters:write', module: 'Masters', action: 'write', description: 'Create/edit masters' },
  { code: 'po:read', module: 'Purchase Orders', action: 'read', description: 'View POs' },
  { code: 'po:create', module: 'Purchase Orders', action: 'create', description: 'Create POs' },
  { code: 'po:approve', module: 'Purchase Orders', action: 'approve', description: 'Approve/reject POs' },
  { code: 'so:read', module: 'Sales Orders', action: 'read', description: 'View SOs' },
  { code: 'so:create', module: 'Sales Orders', action: 'create', description: 'Create SOs' },
  { code: 'so:approve', module: 'Sales Orders', action: 'approve', description: 'Approve/reject SOs' },
  { code: 'logistics:read', module: 'Logistics', action: 'read', description: 'View logistics & fleet' },
  { code: 'logistics:write', module: 'Logistics', action: 'write', description: 'Plan & dispatch vehicles' },
  { code: 'grn:read', module: 'GRN', action: 'read', description: 'View GRNs' },
  { code: 'grn:create', module: 'GRN', action: 'create', description: 'Create unverified GRNs' },
  { code: 'grn:verify', module: 'GRN', action: 'verify', description: 'Verify GRNs & post ledger' },
  { code: 'accounting:read', module: 'Accounting', action: 'read', description: 'View balances & ledgers' },
  { code: 'accounting:write', module: 'Accounting', action: 'write', description: 'Record payments & follow-ups' },
  { code: 'accounting:approve', module: 'Accounting', action: 'approve', description: 'Approve & reverse financial entries' },
  { code: 'transfers:read', module: 'Transfers', action: 'read', description: 'View inter-company transfers' },
  { code: 'transfers:write', module: 'Transfers', action: 'write', description: 'Initiate transfers' },
  { code: 'transfers:approve', module: 'Transfers', action: 'approve', description: 'Approve transfers' },
  { code: 'reports:read', module: 'Reports', action: 'read', description: 'View KPIs & reports' },
  { code: 'admin:manage', module: 'Admin', action: 'manage', description: 'Manage users, branches & FYs' },
  { code: 'audit:read', module: 'Audit', action: 'read', description: 'View audit logs' },
];

async function main() {
  console.log('Seeding RAISE 11 ERP database...');

  // 1. Permissions
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: p,
      create: p,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

  // 2. Roles (6 default roles from specification)
  const roleDefs = [
    {
      code: 'COMPANY_ADMIN',
      name: 'Super Admin / Company Admin',
      perms: allPerms.map((p) => p.code),
    },
    {
      code: 'MANAGEMENT',
      name: 'Management',
      perms: [
        'masters:read', 'po:read', 'po:approve', 'so:read', 'so:approve',
        'logistics:read', 'grn:read', 'accounting:read', 'transfers:read',
        'reports:read', 'audit:read',
      ],
    },
    {
      code: 'ACCOUNTS_SENIOR',
      name: 'Accounts - Senior',
      perms: [
        'masters:read', 'po:read', 'so:read', 'grn:read', 'grn:verify',
        'accounting:read', 'accounting:write', 'accounting:approve',
        'transfers:read', 'transfers:approve', 'reports:read',
      ],
    },
    {
      code: 'ACCOUNTS_JUNIOR',
      name: 'Accounts - Junior',
      perms: [
        'masters:read', 'po:read', 'so:read', 'grn:read',
        'accounting:read', 'accounting:write', 'reports:read',
      ],
    },
    {
      code: 'PLANNER_SENIOR',
      name: 'Planner - Senior',
      perms: [
        'masters:read', 'masters:write',
        'po:read', 'po:create', 'po:approve',
        'so:read', 'so:create', 'so:approve',
        'logistics:read', 'logistics:write',
        'grn:read', 'grn:create', 'grn:verify',
        'reports:read',
      ],
    },
    {
      code: 'PLANNER_JUNIOR',
      name: 'Planner - Junior',
      perms: [
        'masters:read', 'po:read', 'so:read',
        'logistics:read', 'logistics:write',
        'grn:read', 'grn:create', 'reports:read',
      ],
    },
  ];

  const roleMap = new Map<string, string>();
  for (const rd of roleDefs) {
    const role = await prisma.role.upsert({
      where: { code: rd.code },
      update: { name: rd.name, isSystem: true },
      create: { code: rd.code, name: rd.name, isSystem: true },
    });
    roleMap.set(rd.code, role.id);

    for (const pCode of rd.perms) {
      const pid = permByCode.get(pCode);
      if (pid) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: pid } },
          update: {},
          create: { roleId: role.id, permissionId: pid },
        });
      }
    }
  }

  // 3. Companies, Branches, Financial Years
  const c1 = await prisma.company.upsert({
    where: { code: 'R11' },
    update: {},
    create: {
      code: 'R11',
      name: 'RAISE 11 Infra & Trading Pvt Ltd',
      legalName: 'RAISE 11 Infrastructure & Trading Private Limited',
      gstin: '27AABCR1122F1Z5',
      pan: 'AABCR1122F',
      address: '402, Trade Centre, Wakad, Pune',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411057',
      phone: '+91 20 2740 1100',
      email: 'info@rise11.in',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    },
  });

  const c2 = await prisma.company.upsert({
    where: { code: 'R11L' },
    update: {},
    create: {
      code: 'R11L',
      name: 'RAISE 11 Logistics & Aggregates LLP',
      legalName: 'RAISE 11 Logistics & Aggregates LLP',
      gstin: '24AAFFR1188G1Z2',
      pan: 'AAFFR1188G',
      address: 'Plot 14, Sarkhej Industrial Estate, Ahmedabad',
      city: 'Ahmedabad',
      state: 'Gujarat',
      pincode: '382210',
      phone: '+91 79 2689 4400',
      email: 'logistics@rise11.in',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    },
  });

  const b1 = await prisma.branch.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'PUNE' } },
    update: {},
    create: { companyId: c1.id, code: 'PUNE', name: 'Pune Head Office & Depot A', city: 'Pune', state: 'Maharashtra' },
  });
  await prisma.branch.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'NAVI' } },
    update: {},
    create: { companyId: c1.id, code: 'NAVI', name: 'Navi Mumbai Yard', city: 'Navi Mumbai', state: 'Maharashtra' },
  });
  const b2 = await prisma.branch.upsert({
    where: { companyId_code: { companyId: c2.id, code: 'AHM' } },
    update: {},
    create: { companyId: c2.id, code: 'AHM', name: 'Ahmedabad Hub', city: 'Ahmedabad', state: 'Gujarat' },
  });

  const fy1 = await prisma.financialYear.upsert({
    where: { companyId_code: { companyId: c1.id, code: '2026-27' } },
    update: {},
    create: {
      companyId: c1.id,
      code: '2026-27',
      startDate: new Date('2026-04-01T00:00:00+05:30'),
      endDate: new Date('2027-03-31T23:59:59+05:30'),
      isActive: true,
    },
  });
  await prisma.financialYear.upsert({
    where: { companyId_code: { companyId: c2.id, code: '2026-27' } },
    update: {},
    create: {
      companyId: c2.id,
      code: '2026-27',
      startDate: new Date('2026-04-01T00:00:00+05:30'),
      endDate: new Date('2027-03-31T23:59:59+05:30'),
      isActive: true,
    },
  });

  // 4. Users
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const opsHash = await bcrypt.hash('Ops@123', 10);
  const accHash = await bcrypt.hash('Acc@123', 10);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@rise11.in' },
    update: {},
    create: {
      email: 'admin@rise11.in',
      name: 'Rajesh Sharma (Super Admin)',
      phone: '+91 98200 11001',
      passwordHash: adminHash,
      isSuperAdmin: true,
      defaultCompanyId: c1.id,
    },
  });

  const opsUser = await prisma.user.upsert({
    where: { email: 'ops@rise11.in' },
    update: {},
    create: {
      email: 'ops@rise11.in',
      name: 'Vikram Deshmukh (Operations)',
      phone: '+91 98200 11002',
      passwordHash: opsHash,
      isSuperAdmin: false,
      defaultCompanyId: c1.id,
    },
  });

  const accUser = await prisma.user.upsert({
    where: { email: 'accounts@rise11.in' },
    update: {},
    create: {
      email: 'accounts@rise11.in',
      name: 'Priya Kulkarni (Accounts)',
      phone: '+91 98200 11003',
      passwordHash: accHash,
      isSuperAdmin: false,
      defaultCompanyId: c1.id,
    },
  });

  await prisma.userCompanyRole.upsert({
    where: { userId_companyId_roleId: { userId: adminUser.id, companyId: c1.id, roleId: roleMap.get('COMPANY_ADMIN')! } },
    update: {},
    create: { userId: adminUser.id, companyId: c1.id, branchId: b1.id, roleId: roleMap.get('COMPANY_ADMIN')! },
  });
  await prisma.userCompanyRole.upsert({
    where: { userId_companyId_roleId: { userId: adminUser.id, companyId: c2.id, roleId: roleMap.get('COMPANY_ADMIN')! } },
    update: {},
    create: { userId: adminUser.id, companyId: c2.id, branchId: b2.id, roleId: roleMap.get('COMPANY_ADMIN')! },
  });
  await prisma.userCompanyRole.upsert({
    where: { userId_companyId_roleId: { userId: opsUser.id, companyId: c1.id, roleId: roleMap.get('PLANNER_SENIOR')! } },
    update: {},
    create: { userId: opsUser.id, companyId: c1.id, branchId: b1.id, roleId: roleMap.get('PLANNER_SENIOR')! },
  });
  await prisma.userCompanyRole.upsert({
    where: { userId_companyId_roleId: { userId: accUser.id, companyId: c1.id, roleId: roleMap.get('ACCOUNTS_SENIOR')! } },
    update: {},
    create: { userId: accUser.id, companyId: c1.id, branchId: b1.id, roleId: roleMap.get('ACCOUNTS_SENIOR')! },
  });

  // 5. Masters for R11 (Payment Terms, Units, Materials, Vendors, Clients)
  const defaultTerms = [
    { code: 'ADV', name: '100% Advance', creditDays: 0, description: 'Full payment before material dispatch' },
    { code: 'COD', name: 'Against Delivery', creditDays: 0, description: 'Payment upon site delivery & weighbridge' },
    { code: 'NET15', name: 'Net 15 Days', creditDays: 15, description: '15 days credit from verified GRN date' },
    { code: 'NET30', name: 'Net 30 Days', creditDays: 30, description: '30 days credit from verified GRN date' },
  ];
  for (const pt of defaultTerms) {
    await prisma.paymentTerm.upsert({
      where: { companyId_code: { companyId: c1.id, code: pt.code } },
      update: pt,
      create: { companyId: c1.id, ...pt },
    });
  }

  const unitMt = await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'MT' } },
    update: {},
    create: { companyId: c1.id, code: 'MT', name: 'Metric Ton' },
  });
  const unitCft = await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CFT' } },
    update: {},
    create: { companyId: c1.id, code: 'CFT', name: 'Cubic Feet' },
  });
  await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'BRASS' } },
    update: {},
    create: { companyId: c1.id, code: 'BRASS', name: 'Brass (100 Cu.Ft)', conversionToBase: 100 },
  });
  await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'TON' } },
    update: {},
    create: { companyId: c1.id, code: 'TON', name: 'Ton' },
  });
  await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CUM' } },
    update: {},
    create: { companyId: c1.id, code: 'CUM', name: 'Cubic Meter', conversionToBase: 35.3147 },
  });
  await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'LOAD' } },
    update: {},
    create: { companyId: c1.id, code: 'LOAD', name: 'Trip Load' },
  });
  const unitBag = await prisma.materialUnit.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'BAG' } },
    update: {},
    create: { companyId: c1.id, code: 'BAG', name: '50kg Bag' },
  });

  const matAgg20 = await prisma.material.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'MAT-AGG20' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'MAT-AGG20',
      name: '20mm Crushed Aggregate',
      category: 'Aggregates',
      hsnCode: '2517',
      unitId: unitMt.id,
      defaultPurchaseRate: 680,
      defaultSaleRate: 920,
      gstPercent: 5,
      minStock: 200,
      currentStock: 640,
    },
  });
  const matMSand = await prisma.material.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'MAT-MSAND' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'MAT-MSAND',
      name: 'Washed M-Sand (Plastering)',
      category: 'Sand',
      hsnCode: '2505',
      unitId: unitMt.id,
      defaultPurchaseRate: 740,
      defaultSaleRate: 1020,
      gstPercent: 5,
      minStock: 250,
      currentStock: 180,
    },
  });
  await prisma.material.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'MAT-OPC53' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'MAT-OPC53',
      name: 'OPC 53 Grade Cement',
      category: 'Cement',
      hsnCode: '2523',
      unitId: unitBag.id,
      defaultPurchaseRate: 365,
      defaultSaleRate: 415,
      gstPercent: 28,
      minStock: 500,
      currentStock: 1450,
    },
  });
  await prisma.material.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'MAT-GSB' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'MAT-GSB',
      name: 'Granular Sub-Base (GSB)',
      category: 'Aggregates',
      hsnCode: '2517',
      unitId: unitCft.id,
      defaultPurchaseRate: 34,
      defaultSaleRate: 48,
      gstPercent: 5,
      minStock: 1500,
      currentStock: 3200,
    },
  });

  const crusher1 = await prisma.vendor.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CRU-001' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'CRU-001',
      name: 'Deccan Stone Crushers',
      vendorType: 'CRUSHER',
      gstin: '27AABCD4411K1Z8',
      phone: '+91 97650 11890',
      address: 'Wagholi Quarry Zone, Pune',
      state: 'Maharashtra',
      creditDays: 30,
    },
  });
  const crusher2 = await prisma.vendor.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CRU-002' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'CRU-002',
      name: 'Sahyadri Basalt Crushers',
      vendorType: 'CRUSHER',
      gstin: '27AABCS8821M1Z1',
      phone: '+91 98220 55412',
      address: 'Lonavala Crusher Belt, Pune',
      state: 'Maharashtra',
      creditDays: 15,
      paymentTerms: 'Net 15 Days',
    },
  });
  await prisma.vendor.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'TRN-V01' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'TRN-V01',
      name: 'Shivam Bulk Carriers (Transporter)',
      vendorType: 'TRANSPORTER',
      taxMode: 'RCM',
      tdsPercent: 1,
      gstin: '27AABCS1120E1Z3',
      phone: '+91 98900 33221',
      address: 'Nigdi Transport Nagar, Pune',
      state: 'Maharashtra',
      creditDays: 30,
      paymentTerms: 'Net 30 Days',
    },
  });
  await prisma.vendor.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'FOR-V01' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'FOR-V01',
      name: 'UltraCore FOR Supplies',
      vendorType: 'FOR',
      taxMode: 'GST',
      tdsPercent: 0.1,
      gstin: '27AABCU5521H1Z9',
      phone: '+91 98201 44110',
      address: 'Chakan MIDC, Pune',
      state: 'Maharashtra',
      creditDays: 30,
      paymentTerms: 'Net 30 Days',
    },
  });

  const client1 = await prisma.client.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CLI-001' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'CLI-001',
      name: 'Apex Infra Builders',
      gstin: '27AABCA9912D1Z4',
      phone: '+91 98201 88770',
      billingAddress: 'Baner Road, Pune',
      shippingAddress: 'Skyline Tower Phase II, Hinjewadi',
      state: 'Maharashtra',
      creditLimit: 5000000,
      creditDays: 30,
    },
  });
  const client2 = await prisma.client.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'CLI-002' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'CLI-002',
      name: 'MetroLink Contractors',
      gstin: '27AABCM3341P1Z9',
      phone: '+91 98112 77320',
      billingAddress: 'Vashi Sector 17, Navi Mumbai',
      shippingAddress: 'Ring Road Flyover Pier 9, Pune',
      state: 'Maharashtra',
      creditLimit: 7500000,
      creditDays: 45,
    },
  });

  const trn1 = await prisma.transporter.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'TRN-001' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'TRN-001',
      name: 'Shivam Bulk Carriers',
      gstin: '27AABCS1120E1Z3',
      phone: '+91 98900 33221',
      address: 'Nigdi Transport Nagar, Pune',
      tdsPercent: 1,
    },
  });
  const trn2 = await prisma.transporter.upsert({
    where: { companyId_code: { companyId: c1.id, code: 'TRN-002' } },
    update: {},
    create: {
      companyId: c1.id,
      code: 'TRN-002',
      name: 'Western Freight Movers',
      gstin: '27AABCW7740B1Z7',
      phone: '+91 97640 99812',
      address: 'Kalamboli Steel Market, Navi Mumbai',
      tdsPercent: 1,
    },
  });

  const veh1 = await prisma.vehicle.upsert({
    where: { companyId_registrationNo: { companyId: c1.id, registrationNo: 'MH-12-TR-4490' } },
    update: {},
    create: {
      companyId: c1.id,
      transporterId: trn1.id,
      registrationNo: 'MH-12-TR-4490',
      vehicleType: '16T Hyva Tipper',
      capacityMt: 18,
      driverName: 'Ramesh Yadav',
      driverPhone: '+91 98231 10022',
    },
  });
  await prisma.vehicle.upsert({
    where: { companyId_registrationNo: { companyId: c1.id, registrationNo: 'MH-14-CX-1904' } },
    update: {},
    create: {
      companyId: c1.id,
      transporterId: trn2.id,
      registrationNo: 'MH-14-CX-1904',
      vehicleType: '25T 12-Wheeler Dumper',
      capacityMt: 26,
      driverName: 'Vikram Singh',
      driverPhone: '+91 98231 40055',
    },
  });

  // 6. Sample Transactions (Workflow 1: Direct Crusher + Workflow 2: Transporter-Sourced)
  const existingPo = await prisma.purchaseOrder.findFirst({ where: { companyId: c1.id } });
  if (!existingPo) {
    const po1 = await prisma.purchaseOrder.create({
      data: {
        docNumber: 'R11/2026-27/PO/0001',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        procurementMode: 'DIRECT_CRUSHER',
        vendorId: crusher1.id,
        transporterId: trn1.id,
        orderDate: new Date('2026-12-10T00:00:00+05:30'),
        status: 'APPROVED',
        approvalStatus: 'APPROVED',
        subtotal: 68000,
        gstAmount: 3400,
        freightEstimate: 18000,
        totalAmount: 89400,
        createdById: adminUser.id,
        approvedById: adminUser.id,
        approvedAt: new Date(),
        items: {
          create: [
            {
              materialId: matAgg20.id,
              unitId: unitMt.id,
              qty: 100,
              rate: 680,
              gstPercent: 5,
              gstAmount: 3400,
              lineTotal: 71400,
              receivedQty: 18,
            },
          ],
        },
      },
    });

    const so1 = await prisma.salesOrder.create({
      data: {
        docNumber: 'R11/2026-27/SO/0001',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        clientId: client1.id,
        siteAddress: 'Skyline Tower Phase II, Hinjewadi',
        orderDate: new Date('2026-12-10T00:00:00+05:30'),
        status: 'APPROVED',
        approvalStatus: 'APPROVED',
        subtotal: 92000,
        gstAmount: 4600,
        totalAmount: 96600,
        createdById: adminUser.id,
        approvedById: adminUser.id,
        approvedAt: new Date(),
        items: {
          create: [
            {
              materialId: matAgg20.id,
              unitId: unitMt.id,
              qty: 100,
              rate: 920,
              gstPercent: 5,
              gstAmount: 4600,
              lineTotal: 96600,
              deliveredQty: 18,
            },
          ],
        },
      },
    });

    const lp1 = await prisma.logisticsPlan.create({
      data: {
        docNumber: 'R11/2026-27/LP/0001',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        procurementMode: 'DIRECT_CRUSHER',
        purchaseOrderId: po1.id,
        salesOrderId: so1.id,
        crusherVendorId: crusher1.id,
        transporterId: trn1.id,
        clientId: client1.id,
        sourceLocation: 'Deccan Stone Crushers, Wagholi',
        destinationLocation: 'Skyline Tower Phase II, Hinjewadi',
        plannedDate: new Date('2026-12-12T00:00:00+05:30'),
        plannedQty: 100,
        freightRatePerMt: 180,
        estimatedFreight: 18000,
        createdById: adminUser.id,
      },
    });

    const dsp1 = await prisma.vehicleDispatch.create({
      data: {
        docNumber: 'R11/2026-27/DSP/0001',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        logisticsPlanId: lp1.id,
        transporterId: trn1.id,
        vehicleId: veh1.id,
        driverName: 'Ramesh Yadav',
        driverPhone: '+91 98231 10022',
        lrNumber: 'LR-8821',
        ewayBillNo: 'EWB-2710099123',
        dispatchDate: new Date('2026-12-12T00:00:00+05:30'),
        loadedWeight: 18.4,
        unloadedWeight: 18.0,
        freightRate: 180,
        freightAmount: 3240,
        status: 'COMPLETED',
        createdById: adminUser.id,
      },
    });

    // Verified Material GRN
    const grn1 = await prisma.gRN.create({
      data: {
        docNumber: 'R11/2026-27/GRN/0001',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        grnType: 'MATERIAL',
        procurementMode: 'DIRECT_CRUSHER',
        verificationStatus: 'VERIFIED',
        approvalStatus: 'APPROVED',
        purchaseOrderId: po1.id,
        salesOrderId: so1.id,
        dispatchId: dsp1.id,
        vendorId: crusher1.id,
        transporterId: trn1.id,
        clientId: client1.id,
        grnDate: new Date('2026-12-12T00:00:00+05:30'),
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
        verifiedById: adminUser.id,
        verifiedAt: new Date(),
        createdById: opsUser.id,
        items: {
          create: [
            {
              materialId: matAgg20.id,
              unitId: unitMt.id,
              orderedQty: 100,
              challanQty: 18.4,
              receivedQty: 18.0,
              shortageQty: 0.4,
              excessQty: 0,
              rate: 680,
              gstPercent: 5,
              lineAmount: 12852,
            },
          ],
        },
      },
    });

    // Unverified GRN (Transporter-Sourced) ready for verification demo
    await prisma.gRN.create({
      data: {
        docNumber: 'R11/2026-27/GRN/0002',
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        grnType: 'MATERIAL',
        procurementMode: 'TRANSPORTER_SOURCED',
        verificationStatus: 'UNVERIFIED',
        approvalStatus: 'PENDING_APPROVAL',
        transporterId: trn2.id,
        clientId: client2.id,
        grnDate: new Date('2026-12-14T00:00:00+05:30'),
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
        createdById: opsUser.id,
        items: {
          create: [
            {
              materialId: matMSand.id,
              unitId: unitMt.id,
              orderedQty: 25,
              challanQty: 25.0,
              receivedQty: 24.8,
              shortageQty: 0.2,
              excessQty: 0,
              rate: 740,
              gstPercent: 5,
              lineAmount: 19269.6,
            },
          ],
        },
      },
    });

    // Ledger entries for verified GRN-0001
    await prisma.ledgerEntry.createMany({
      data: [
        {
          companyId: c1.id,
          branchId: b1.id,
          financialYearId: fy1.id,
          partyType: 'VENDOR',
          partyId: crusher1.id,
          referenceType: 'GRN',
          referenceId: grn1.id,
          referenceDocNo: grn1.docNumber,
          direction: 'CREDIT',
          amount: 12580,
          description: `Material supply against ${grn1.docNumber}`,
          entryDate: new Date('2026-12-12T00:00:00+05:30'),
          createdById: adminUser.id,
        },
        {
          companyId: c1.id,
          branchId: b1.id,
          financialYearId: fy1.id,
          partyType: 'TRANSPORTER',
          partyId: trn1.id,
          referenceType: 'GRN',
          referenceId: grn1.id,
          referenceDocNo: grn1.docNumber,
          direction: 'CREDIT',
          amount: 3240,
          description: `Freight against ${grn1.docNumber}`,
          entryDate: new Date('2026-12-12T00:00:00+05:30'),
          createdById: adminUser.id,
        },
        {
          companyId: c1.id,
          branchId: b1.id,
          financialYearId: fy1.id,
          partyType: 'CLIENT',
          partyId: client1.id,
          referenceType: 'GRN',
          referenceId: grn1.id,
          referenceDocNo: grn1.docNumber,
          direction: 'DEBIT',
          amount: 17388,
          description: `Delivery billed against ${grn1.docNumber}`,
          entryDate: new Date('2026-12-12T00:00:00+05:30'),
          createdById: adminUser.id,
        },
      ],
    });

    await prisma.paymentFollowUp.create({
      data: {
        companyId: c1.id,
        branchId: b1.id,
        financialYearId: fy1.id,
        partyType: 'CLIENT',
        partyId: client1.id,
        followUpDate: new Date('2026-12-14T00:00:00+05:30'),
        nextFollowUpDate: new Date('2026-12-18T00:00:00+05:30'),
        promisedAmount: 17388,
        contactPerson: 'Sandeep Joshi (Site Accounts)',
        remarks: 'Confirmed NEFT release after site engineer sign-off.',
        status: 'PROMISED',
        assignedToId: accUser.id,
        createdById: accUser.id,
      },
    });

    await prisma.documentSequence.createMany({
      data: [
        { companyId: c1.id, financialYearId: fy1.id, docType: 'PO', prefix: 'R11/2026-27/PO', lastNumber: 1 },
        { companyId: c1.id, financialYearId: fy1.id, docType: 'SO', prefix: 'R11/2026-27/SO', lastNumber: 1 },
        { companyId: c1.id, financialYearId: fy1.id, docType: 'LP', prefix: 'R11/2026-27/LP', lastNumber: 1 },
        { companyId: c1.id, financialYearId: fy1.id, docType: 'DSP', prefix: 'R11/2026-27/DSP', lastNumber: 1 },
        { companyId: c1.id, financialYearId: fy1.id, docType: 'GRN', prefix: 'R11/2026-27/GRN', lastNumber: 2 },
      ],
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
