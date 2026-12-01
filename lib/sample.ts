// The input template (same shape as the official one) and a 12-creator demo roster.
import ExcelJS from "exceljs";

type Row = (string | number)[];
const CREATOR_HEAD = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_HEAD = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

async function workbook(creators: Row[], invites: Row[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Creators").addRows([CREATOR_HEAD, ...creators]);
  wb.addWorksheet("Invitations").addRows([INVITE_HEAD, ...invites]);
  for (const ws of wb.worksheets) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 24));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const templateWorkbook = () =>
  workbook(
    [["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]],
    [["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]],
  );

const NAMES = ["Riya Kapoor", "Aarav Mehta", "Sana Iyer", "Kabir Shah", "Ishita Rao", "Dev Malhotra", "Neha Bansal", "Rohan Verma", "Tara Nair", "Aditya Joshi", "Meera Pillai", "Zoya Khan"];
const STD = [10000, 8000, 12000, 9000, 15000, 7500, 11000, 9500, 13000, 8500, 10500, 12500];

export function sampleWorkbook() {
  const creators = NAMES.map<Row>((name, i) => {
    const std = STD[i];
    return [`C${String(i + 1).padStart(3, "0")}`, name, `${name.toLowerCase().replace(" ", ".")}@example.com`, "Skincare", std, Math.round((std * 1.4) / 500) * 500];
  });
  const invites = NAMES.map<Row>((_, i) => [
    `INV-${String(i + 1).padStart(3, "0")}`, `C${String(i + 1).padStart(3, "0")}`, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com",
  ]);
  return workbook(creators, invites);
}
