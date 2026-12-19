import { Response } from 'express';
import PDFDocument from 'pdfkit';

function fmtInr(val: unknown): string {
  const n = Number(val || 0);
  return `Rs. ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function drawHeader(doc: PDFKit.PDFDocument, company: any, branch: any, title: string, docNo: string, dateStr: string, extraMeta?: string) {
  doc.rect(0, 0, doc.page.width, 86).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(16).text(company?.name || 'RAISE 11 INFRA & TRADING', 40, 22);
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(8.5)
    .text(`Branch: ${branch?.name || 'Head Office'} | GSTIN: ${company?.gstin || 'N/A'}`, 40, 44)
    .text(`Currency: INR | Timezone: Asia/Kolkata`, 40, 57);

  doc.fillColor('#38bdf8').font('Helvetica-Bold').fontSize(13).text(title, 340, 20, { width: 215, align: 'right' });
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5).text(docNo, 340, 38, { width: 215, align: 'right' });
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(8.5).text(`Date: ${dateStr}`, 340, 52, { width: 215, align: 'right' });
  if (extraMeta) {
    doc.text(extraMeta, 340, 64, { width: 215, align: 'right' });
  }
  doc.fillColor('#0f172a');
  doc.y = 104;
}

function drawFooter(doc: PDFKit.PDFDocument) {
  const bottom = doc.page.height - 55;
  doc.moveTo(40, bottom).lineTo(555, bottom).strokeColor('#cbd5e1').stroke();
  doc.fillColor('#64748b').font('Helvetica').fontSize(8)
    .text('Computer Generated Document — RAISE 11 ERP', 40, bottom + 10)
    .text('Authorized Signatory', 420, bottom + 10, { width: 135, align: 'right' });
}

export function sendPurchaseOrderPdf(res: Response, po: any): void {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${po.docNumber.replace(/\//g, '-')}.pdf"`);
  doc.pipe(res);

  drawHeader(doc, po.company, po.branch, 'PURCHASE ORDER', po.docNumber, fmtDate(po.orderDate), `Status: ${po.isInactive ? 'INACTIVE / SUPERSEDED' : po.approvalStatus}`);

  // Party & Terms Box
  const boxY = doc.y;
  doc.roundedRect(40, boxY, 250, 82, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.roundedRect(305, boxY, 250, 82, 4).fillAndStroke('#f8fafc', '#cbd5e1');

  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8).text('VENDOR / CRUSHER', 50, boxY + 8);
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(po.vendor?.name || '-', 50, boxY + 20, { width: 230 });
  doc.font('Helvetica').fontSize(8)
    .text(`GSTIN: ${po.vendor?.gstin || '-'}`, 50, boxY + 35)
    .text(`Address: ${po.vendorAddress || po.vendor?.address || '-'}`, 50, boxY + 47, { width: 230 });

  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8).text('LOGISTICS & TERMS', 315, boxY + 8);
  doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5)
    .text(`Mode: ${po.procurementMode}`, 315, boxY + 22)
    .text(`Transporter: ${po.transporter?.name || 'N/A'}`, 315, boxY + 35)
    .text(`Delivery: ${po.deliveryLocation || 'Buyer Site'}`, 315, boxY + 48)
    .text(`Terms: ${po.paymentTerms || '30 Days Net'}`, 315, boxY + 61);

  let y = boxY + 100;
  doc.rect(40, y, 515, 22).fill('#1e293b');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
  doc.text('#', 48, y + 7, { width: 20 });
  doc.text('Material Description', 70, y + 7, { width: 185 });
  doc.text('Qty', 260, y + 7, { width: 55, align: 'right' });
  doc.text('Rate', 320, y + 7, { width: 75, align: 'right' });
  doc.text('GST %', 400, y + 7, { width: 45, align: 'right' });
  doc.text('Line Total', 450, y + 7, { width: 97, align: 'right' });
  y += 22;

  doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
  (po.items || []).forEach((item: any, idx: number) => {
    if (idx % 2 === 1) doc.rect(40, y, 515, 20).fill('#f8fafc');
    doc.fillColor('#0f172a');
    doc.text(String(idx + 1), 48, y + 6, { width: 20 });
    doc.text(`${item.material?.name || 'Material'} (${item.unit?.code || 'MT'})`, 70, y + 6, { width: 185 });
    doc.text(Number(item.qty).toFixed(2), 260, y + 6, { width: 55, align: 'right' });
    doc.text(fmtInr(item.rate), 320, y + 6, { width: 75, align: 'right' });
    doc.text(`${Number(item.gstPercent)}%`, 400, y + 6, { width: 45, align: 'right' });
    doc.text(fmtInr(item.lineTotal), 450, y + 6, { width: 97, align: 'right' });
    y += 20;
  });

  y += 12;
  doc.roundedRect(335, y, 220, 76, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.fillColor('#334155').font('Helvetica').fontSize(8.5);
  doc.text('Subtotal:', 345, y + 10);
  doc.text(fmtInr(po.subtotal), 445, y + 10, { width: 100, align: 'right' });
  doc.text('GST Amount:', 345, y + 25);
  doc.text(fmtInr(po.gstAmount), 445, y + 25, { width: 100, align: 'right' });
  doc.text('Freight Estimate:', 345, y + 40);
  doc.text(fmtInr(po.freightEstimate), 445, y + 40, { width: 100, align: 'right' });
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
  doc.text('Grand Total:', 345, y + 56);
  doc.text(fmtInr(po.totalAmount), 445, y + 56, { width: 100, align: 'right' });

  drawFooter(doc);
  doc.end();
}

export function sendSalesOrderPdf(res: Response, so: any): void {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${so.docNumber.replace(/\//g, '-')}.pdf"`);
  doc.pipe(res);

  drawHeader(doc, so.company, so.branch, 'SALES ORDER', so.docNumber, fmtDate(so.orderDate), `Status: ${so.isInactive ? 'INACTIVE / SUPERSEDED' : so.status}`);

  const boxY = doc.y;
  doc.roundedRect(40, boxY, 250, 78, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.roundedRect(305, boxY, 250, 78, 4).fillAndStroke('#f8fafc', '#cbd5e1');

  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8).text('BUYER / CLIENT', 50, boxY + 8);
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(so.client?.name || '-', 50, boxY + 20, { width: 230 });
  doc.font('Helvetica').fontSize(8)
    .text(`GSTIN: ${so.client?.gstin || '-'}`, 50, boxY + 35)
    .text(`Site: ${so.siteAddress || '-'}`, 50, boxY + 47, { width: 230 });

  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8).text('ORDER TERMS', 315, boxY + 8);
  doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5)
    .text(`Sales Person: ${so.salesPerson || '-'}`, 315, boxY + 22)
    .text(`Expiry Date: ${fmtDate(so.expiryDate)}`, 315, boxY + 35)
    .text(`Payment: ${so.paymentTerms || '30 Days Net'}`, 315, boxY + 48)
    .text(`Billing: ${so.billingTerms || 'Tax Invoice'}`, 315, boxY + 61);

  let y = boxY + 96;
  doc.rect(40, y, 515, 22).fill('#1e293b');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
  doc.text('#', 48, y + 7, { width: 20 });
  doc.text('Material Description', 70, y + 7, { width: 185 });
  doc.text('Qty', 260, y + 7, { width: 55, align: 'right' });
  doc.text('Rate', 320, y + 7, { width: 75, align: 'right' });
  doc.text('GST %', 400, y + 7, { width: 45, align: 'right' });
  doc.text('Line Total', 450, y + 7, { width: 97, align: 'right' });
  y += 22;

  doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
  (so.items || []).forEach((item: any, idx: number) => {
    if (idx % 2 === 1) doc.rect(40, y, 515, 20).fill('#f8fafc');
    doc.fillColor('#0f172a');
    doc.text(String(idx + 1), 48, y + 6, { width: 20 });
    doc.text(`${item.material?.name || 'Material'} (${item.unit?.code || 'MT'})`, 70, y + 6, { width: 185 });
    doc.text(Number(item.qty).toFixed(2), 260, y + 6, { width: 55, align: 'right' });
    doc.text(fmtInr(item.rate), 320, y + 6, { width: 75, align: 'right' });
    doc.text(`${Number(item.gstPercent)}%`, 400, y + 6, { width: 45, align: 'right' });
    doc.text(fmtInr(item.lineTotal), 450, y + 6, { width: 97, align: 'right' });
    y += 20;
  });

  y += 12;
  doc.roundedRect(335, y, 220, 60, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.fillColor('#334155').font('Helvetica').fontSize(8.5);
  doc.text('Subtotal:', 345, y + 10);
  doc.text(fmtInr(so.subtotal), 445, y + 10, { width: 100, align: 'right' });
  doc.text('GST Amount:', 345, y + 25);
  doc.text(fmtInr(so.gstAmount), 445, y + 25, { width: 100, align: 'right' });
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
  doc.text('Grand Total:', 345, y + 41);
  doc.text(fmtInr(so.totalAmount), 445, y + 41, { width: 100, align: 'right' });

  drawFooter(doc);
  doc.end();
}

export function sendGrnPdf(res: Response, grn: any): void {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${grn.docNumber.replace(/\//g, '-')}.pdf"`);
  doc.pipe(res);

  drawHeader(doc, grn.company, grn.branch, `GOODS RECEIPT NOTE (${grn.grnType})`, grn.docNumber, fmtDate(grn.grnDate), `Verification: ${grn.verificationStatus}`);

  const y = doc.y;
  doc.roundedRect(40, y, 515, 76, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text('Weighbridge & Party Details', 52, y + 10);
  doc.font('Helvetica').fontSize(8.5)
    .text(`Procurement Mode: ${grn.procurementMode} | Crusher/Vendor: ${grn.vendor?.name || grn.crusherName || '-'} | Transporter: ${grn.transporter?.name || '-'}`, 52, y + 26)
    .text(`Challan No: ${grn.challanNo || '-'} | Challan Qty: ${Number(grn.challanQty).toFixed(3)} | Weighbridge Net: ${Number(grn.weighbridgeNet).toFixed(3)}`, 52, y + 41)
    .text(`Gross: ${Number(grn.weighbridgeGross).toFixed(3)} | Tare: ${Number(grn.weighbridgeTare).toFixed(3)} | Shortage: ${Number(grn.shortageQty).toFixed(3)} | Excess: ${Number(grn.excessQty).toFixed(3)}`, 52, y + 56);

  const fy = y + 92;
  doc.roundedRect(40, fy, 515, 92, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.font('Helvetica-Bold').fontSize(9).text('Accounting & Payable Summary', 52, fy + 10);
  doc.font('Helvetica').fontSize(8.5)
    .text(`Material Amount: ${fmtInr(grn.materialAmount)}`, 52, fy + 26)
    .text(`Freight Amount: ${fmtInr(grn.freightAmount)}`, 300, fy + 26)
    .text(`GST Amount: ${fmtInr(grn.gstAmount)}`, 52, fy + 42)
    .text(`Deductions: ${fmtInr(grn.deductionAmount)} ${grn.deductionReason ? `(${grn.deductionReason})` : ''}`, 300, fy + 42)
    .font('Helvetica-Bold').fontSize(10)
    .text(`Net Payable: ${fmtInr(grn.netPayableAmount)}`, 52, fy + 64)
    .text(`Client Billable: ${fmtInr(grn.clientBillAmount)}`, 300, fy + 64);

  drawFooter(doc);
  doc.end();
}

export function sendPaymentAdvicePdf(res: Response, payment: any): void {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${payment.docNumber.replace(/\//g, '-')}-advice.pdf"`);
  doc.pipe(res);

  drawHeader(doc, payment.company, null, 'PAYMENT ADVICE', payment.docNumber, fmtDate(payment.paymentDate), `Mode: ${payment.paymentMode}`);

  const y = doc.y;
  doc.roundedRect(40, y, 515, 72, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.font('Helvetica-Bold').fontSize(9).text(`Paid To: ${payment.partyName || payment.partyId} (${payment.partyType})`, 52, y + 12);
  doc.font('Helvetica').fontSize(8.5)
    .text(`UTR / Reference No: ${payment.referenceNo || '-'}`, 52, y + 30)
    .text(`Gross Settled: ${fmtInr(payment.amount)} | TDS Deducted: ${fmtInr(payment.tdsAmount || 0)} | Net Paid: ${fmtInr(payment.netAmount || payment.amount)}`, 52, y + 48);

  if (Array.isArray(payment.fifoAllocations) && payment.fifoAllocations.length > 0) {
    let ay = y + 90;
    doc.rect(40, ay, 515, 22).fill('#1e293b');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
    doc.text('FIFO Settled GRN / Bill', 50, ay + 7);
    doc.text('Date', 260, ay + 7);
    doc.text('Settled Amount', 400, ay + 7, { width: 145, align: 'right' });
    ay += 22;
    doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
    for (const alloc of payment.fifoAllocations) {
      doc.text(alloc.docNumber, 50, ay + 6);
      doc.text(fmtDate(alloc.date), 260, ay + 6);
      doc.text(fmtInr(alloc.settledAmount), 400, ay + 6, { width: 145, align: 'right' });
      ay += 18;
    }
  }

  drawFooter(doc);
  doc.end();
}

export function sendPartyLedgerPdf(
  res: Response,
  opts: { company: any; partyName: string; partyType: string; totalDebit: number; totalCredit: number; closingBalance: number; entries: any[] }
): void {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="ledger-${opts.partyType.toLowerCase()}.pdf"`);
  doc.pipe(res);

  drawHeader(doc, opts.company, null, 'PARTY ACCOUNT LEDGER', `${opts.partyType} STATEMENT`, fmtDate(new Date()), `Party: ${opts.partyName}`);

  let y = doc.y;
  doc.roundedRect(40, y, 515, 48, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.font('Helvetica-Bold').fontSize(9).text(`Total Debit: ${fmtInr(opts.totalDebit)}`, 52, y + 16);
  doc.text(`Total Credit: ${fmtInr(opts.totalCredit)}`, 220, y + 16);
  doc.fillColor('#1d4ed8').text(`Closing Balance: ${fmtInr(opts.closingBalance)}`, 380, y + 16, { width: 165, align: 'right' });

  y += 64;
  doc.rect(40, y, 515, 22).fill('#1e293b');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
  doc.text('Date', 48, y + 7, { width: 65 });
  doc.text('Voucher / Ref', 115, y + 7, { width: 115 });
  doc.text('Particulars', 235, y + 7, { width: 160 });
  doc.text('Debit', 398, y + 7, { width: 72, align: 'right' });
  doc.text('Credit', 475, y + 7, { width: 72, align: 'right' });
  y += 22;

  doc.fillColor('#0f172a').font('Helvetica').fontSize(8);
  opts.entries.forEach((e, idx) => {
    if (idx % 2 === 1) doc.rect(40, y, 515, 18).fill('#f8fafc');
    doc.fillColor('#0f172a');
    doc.text(fmtDate(e.entryDate), 48, y + 5, { width: 65 });
    doc.text(e.referenceDocNo || '-', 115, y + 5, { width: 115 });
    doc.text(e.description || '-', 235, y + 5, { width: 160 });
    doc.text(e.direction === 'DEBIT' ? fmtInr(e.amount) : '-', 398, y + 5, { width: 72, align: 'right' });
    doc.text(e.direction === 'CREDIT' ? fmtInr(e.amount) : '-', 475, y + 5, { width: 72, align: 'right' });
    y += 18;
  });

  drawFooter(doc);
  doc.end();
}
