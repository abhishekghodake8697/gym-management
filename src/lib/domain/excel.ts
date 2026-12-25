import ExcelJS from 'exceljs';
import { formatDisplayDate, formatISTTimestamp, getTodayIST } from '@/lib/dates/ist';
import type { ClientWithStatus } from '@/lib/domain/types';

const FORMULA_PREFIX_REGEX = /^[\s\u0000-\u001f]*[=+\-@\t\r]/;

/**
 * Escapes spreadsheet formula injection characters (=, +, -, @, tab, CR)
 * by prefixing a single quote so Excel treats the value strictly as literal text.
 */
export function escapeSpreadsheetValue(value: string | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (!str) {
    return '';
  }
  if (/^[=+\-@\t\r]/.test(str) || FORMULA_PREFIX_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF14213D' },
  };
  row.alignment = { vertical: 'middle' };
  row.height = 24;
}

function appendClientHistorySheets(
  workbook: ExcelJS.Workbook,
  client: ClientWithStatus
) {
  const renewalSheet = workbook.addWorksheet('Membership History');
  renewalSheet.columns = [
    { header: 'Date', key: 'date', width: 15 },
    { header: 'Type', key: 'type', width: 12 },
    { header: 'Plan', key: 'plan', width: 14 },
    { header: 'Start Date', key: 'startDate', width: 15 },
    { header: 'End Date', key: 'endDate', width: 15 },
    { header: 'Fee (INR)', key: 'fee', width: 13 },
    { header: 'Paid (INR)', key: 'amountPaid', width: 13 },
    { header: 'Balance Due (INR)', key: 'balanceDue', width: 17 },
    { header: 'Payment Mode', key: 'paymentMode', width: 15 },
    { header: 'Notes', key: 'notes', width: 32 },
  ];
  styleHeaderRow(renewalSheet.getRow(1));

  for (const entry of client.renewalHistory) {
    const row = renewalSheet.addRow({
      date: escapeSpreadsheetValue(formatDisplayDate(entry.date)),
      type: escapeSpreadsheetValue(entry.type),
      plan: escapeSpreadsheetValue(entry.plan),
      startDate: escapeSpreadsheetValue(formatDisplayDate(entry.startDate)),
      endDate: escapeSpreadsheetValue(formatDisplayDate(entry.endDate)),
      fee: entry.fee,
      amountPaid: entry.amountPaid,
      balanceDue: entry.balanceDue,
      paymentMode: escapeSpreadsheetValue(entry.paymentMode),
      notes: escapeSpreadsheetValue(entry.notes ?? ''),
    });
    row.getCell('fee').numFmt = '₹#,##0';
    row.getCell('amountPaid').numFmt = '₹#,##0';
    row.getCell('balanceDue').numFmt = '₹#,##0';
  }
  renewalSheet.views = [{ state: 'frozen', ySplit: 1 }];

  const paymentSheet = workbook.addWorksheet('Payment Ledger');
  paymentSheet.columns = [
    { header: 'Date', key: 'date', width: 15 },
    { header: 'Purpose', key: 'purpose', width: 22 },
    { header: 'Amount (INR)', key: 'amount', width: 15 },
    { header: 'Payment Mode', key: 'paymentMode', width: 15 },
    { header: 'Notes', key: 'notes', width: 36 },
  ];
  styleHeaderRow(paymentSheet.getRow(1));

  for (const pay of client.paymentHistory) {
    const row = paymentSheet.addRow({
      date: escapeSpreadsheetValue(formatDisplayDate(pay.date)),
      purpose: escapeSpreadsheetValue(pay.purpose),
      amount: pay.amount,
      paymentMode: escapeSpreadsheetValue(pay.paymentMode),
      notes: escapeSpreadsheetValue(pay.notes ?? ''),
    });
    row.getCell('amount').numFmt = '₹#,##0';
  }
  paymentSheet.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function generateClientsWorkbookBuffer(
  clients: ClientWithStatus[],
  sheetTitle: string = 'Clients Export',
  todayIST: string = getTodayIST(),
  includeSingleClientHistory: boolean = false
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Tungsten Fitness';
  workbook.created = new Date();

  const safeSheetName =
    sheetTitle.replace(/[*?:\\/\[\]]/g, '').slice(0, 31) || 'Clients';

  const sheet = workbook.addWorksheet(safeSheetName);

  sheet.columns = [
    { header: 'Member ID', key: 'id', width: 13 },
    { header: 'Full Name', key: 'fullName', width: 24 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Email', key: 'email', width: 26 },
    { header: 'Plan', key: 'plan', width: 14 },
    { header: 'Start Date', key: 'startDate', width: 15 },
    { header: 'End Date', key: 'endDate', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Days Left', key: 'daysRemaining', width: 12 },
    { header: 'Days Overdue', key: 'daysOverdue', width: 14 },
    { header: 'Fee (INR)', key: 'fee', width: 13 },
    { header: 'Paid (INR)', key: 'amountPaid', width: 13 },
    { header: 'Balance Due (INR)', key: 'balanceDue', width: 17 },
    { header: 'Payment Mode', key: 'paymentMode', width: 15 },
    { header: 'Last Reminded', key: 'lastRemindedOn', width: 24 },
    { header: 'Notes', key: 'notes', width: 32 },
  ];

  styleHeaderRow(sheet.getRow(1));

  for (const client of clients) {
    const statusLabel =
      client.status === 'active'
        ? 'Active'
        : client.status === 'expiring'
        ? 'Expiring'
        : 'Expired';

    const row = sheet.addRow({
      id: escapeSpreadsheetValue(client.id),
      fullName: escapeSpreadsheetValue(client.fullName),
      phone: escapeSpreadsheetValue(client.phone),
      email: escapeSpreadsheetValue(client.email),
      plan: escapeSpreadsheetValue(client.plan),
      startDate: escapeSpreadsheetValue(formatDisplayDate(client.startDate)),
      endDate: escapeSpreadsheetValue(formatDisplayDate(client.endDate)),
      status: escapeSpreadsheetValue(statusLabel),
      daysRemaining: client.daysRemaining,
      daysOverdue: client.daysOverdue,
      fee: client.fee,
      amountPaid: client.amountPaid,
      balanceDue: client.balanceDue,
      paymentMode: escapeSpreadsheetValue(client.paymentMode),
      lastRemindedOn: escapeSpreadsheetValue(
        client.lastRemindedOn
          ? `${formatISTTimestamp(client.lastRemindedOn)} (${client.lastReminderChannel ?? 'Unknown'})`
          : 'Not yet'
      ),
      notes: escapeSpreadsheetValue(client.notes),
    });

    row.getCell('fee').numFmt = '₹#,##0';
    row.getCell('amountPaid').numFmt = '₹#,##0';
    row.getCell('balanceDue').numFmt = '₹#,##0';
  }

  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = {
    from: 'A1',
    to: `P${Math.max(1, clients.length + 1)}`,
  };

  // Add a subtle metadata footer row separated by a blank row
  sheet.addRow([]);
  const metaRow = sheet.addRow([
    escapeSpreadsheetValue(`Exported on: ${formatDisplayDate(todayIST)}`),
    escapeSpreadsheetValue(`Total exported: ${clients.length}`),
  ]);
  metaRow.font = { italic: true, color: { argb: 'FF64748B' } };

  if (includeSingleClientHistory && clients.length === 1) {
    appendClientHistorySheets(workbook, clients[0]);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
