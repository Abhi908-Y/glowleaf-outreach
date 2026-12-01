// Fills the professor's own template (same sheets, headers, styles, widths) with a 6-creator, 2-manager test.
// Usage: node scripts/make-two-manager-test.mjs <template.xlsx> <out.xlsx> <managerA> <managerB> <influencerInbox> [campaign] [aliasPrefix]
// A different aliasPrefix (e.g. d) gives a second sheet whose offers are easy to tell apart from the first.
// The six influencers are plus-addresses of one inbox (name+c1@host ... +c6), three per manager.
import ExcelJS from "exceljs";

const [template, out, managerA, managerB, inbox, campaign = "Glow Serum Launch", prefix = "c"] = process.argv.slice(2);
const [user, host] = inbox.split("@");
const first = [
  ["Aanya Mehta", "Skincare"], ["Bhavna Rao", "Lifestyle"], ["Chirag Shah", "Haircare"],
  ["Diya Kapoor", "Makeup"], ["Esha Nair", "Wellness"], ["Farhan Qureshi", "Skincare"],
];
const second = [
  ["Gauri Iyer", "Skincare"], ["Hriday Sen", "Haircare"], ["Ishita Bose", "Makeup"],
  ["Jay Malhotra", "Lifestyle"], ["Kabir Anand", "Wellness"], ["Lavanya Reddy", "Skincare"],
];
const names = prefix === "c" ? first : second;

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(template);
const creators = wb.getWorksheet("Creators");
const invites = wb.getWorksheet("Invitations");

// Row 2 of the template is the style reference for every row we add.
function put(ws, n, values) {
  const ref = ws.getRow(2);
  const row = ws.getRow(n);
  values.forEach((v, i) => {
    const cell = row.getCell(i + 1);
    cell.value = v;
    cell.style = JSON.parse(JSON.stringify(ref.getCell(i + 1).style));
  });
  row.commit();
}
names.forEach(([name, niche], i) => {
  const id = String(i + 1).padStart(3, "0");
  put(creators, i + 2, [`C${id}`, name, `${user}+${prefix}${i + 1}@${host}`, niche, 10000, 14000]);
  put(invites, i + 2, [`INV-${id}`, `C${id}`, campaign, "1 Reel and 2 Stories", "2026-12-31", i < 3 ? managerA : managerB]);
});
await wb.xlsx.writeFile(out);
console.log("written", out);
