// Builds the 6-creator live test sheet. Usage: node scripts/make-live-test.mjs <out.xlsx> <manager> <gmailUser> <otherInbox>
// Creators 1-4 and 6 are plus-addresses of the Gmail user (all land in one inbox); creator 5 is the other inbox.
import ExcelJS from "exceljs";

const [out, manager, gmail, other] = process.argv.slice(2);
const [user, host] = gmail.split("@");
const addr = (n) => `${user}+c${n}@${host}`;
const who = [
  ["Aanya Mehta", "Skincare", addr(1)],
  ["Bhavna Rao", "Lifestyle", addr(2)],
  ["Chirag Shah", "Haircare", addr(3)],
  ["Diya Kapoor", "Makeup", addr(4)],
  ["Esha Nair", "Wellness", other],
  ["Farhan Qureshi", "Skincare", addr(6)],
];

const wb = new ExcelJS.Workbook();
wb.addWorksheet("Creators").addRows([
  ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"],
  ...who.map(([n, niche, e], i) => [`C00${i + 1}`, n, e, niche, 10000, 14000]),
]);
wb.addWorksheet("Invitations").addRows([
  ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"],
  ...who.map((_, i) => [`INV-00${i + 1}`, `C00${i + 1}`, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-31", manager]),
]);
await wb.xlsx.writeFile(out);
console.log("written", out);
