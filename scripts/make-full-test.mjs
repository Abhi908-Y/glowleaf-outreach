// Builds the 11-creator full live-test sheet (template format, two sheets, no answers).
// Usage: node scripts/make-full-test.mjs <out.xlsx> <manager> <gmailUser> <otherInbox>
// Creators 1-8, 10, 11 are plus-addresses of the Gmail user (all land in one inbox); creator 9 is the other inbox.
import ExcelJS from "exceljs";

const [out, manager, gmail, other] = process.argv.slice(2);
const [user, host] = gmail.split("@");
const addr = (n) => `${user}+c${n}@${host}`;
const who = [
  ["Aanya Mehta", "Skincare"],
  ["Bhavna Rao", "Lifestyle"],
  ["Chirag Shah", "Haircare"],
  ["Diya Kapoor", "Makeup"],
  ["Esha Nair", "Wellness"],
  ["Farhan Qureshi", "Skincare"],
  ["Gauri Iyer", "Lifestyle"],
  ["Hriday Sen", "Haircare"],
  ["Ishita Bose", "Makeup"],
  ["Jay Malhotra", "Skincare"],
  ["Kabir Anand", "Wellness"],
].map(([name, niche], i) => [name, niche, i === 8 ? other : addr(i + 1)]);

const wb = new ExcelJS.Workbook();
wb.addWorksheet("Creators").addRows([
  ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"],
  ...who.map(([n, niche, e], i) => [`C${String(i + 1).padStart(3, "0")}`, n, e, niche, 10000, 14000]),
]);
wb.addWorksheet("Invitations").addRows([
  ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"],
  ...who.map((_, i) => [`INV-${String(i + 1).padStart(3, "0")}`, `C${String(i + 1).padStart(3, "0")}`, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-31", manager]),
]);
await wb.xlsx.writeFile(out);
console.log("written", out);
