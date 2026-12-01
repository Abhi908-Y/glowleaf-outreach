// Builds test-data/Glowleaf_Input_100_Influencers.xlsx: the official input template shape only
// (sheets "Creators" and "Invitations", same columns, same order). No replies, no answers.
import ExcelJS from "exceljs";

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(1129);
const pick = (a) => a[Math.floor(rand() * a.length)];
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const round500 = (x) => Math.round(x / 500) * 500;

const FIRST = ["Aanya", "Aarav", "Advik", "Anika", "Arjun", "Bhavna", "Chirag", "Deepa", "Dhruv", "Esha", "Farhan", "Gauri", "Harsh", "Isha", "Jatin", "Kavya", "Kunal", "Lata", "Mohit", "Nandini", "Omkar", "Pallavi", "Rahul", "Riya", "Rohan", "Saanvi", "Sahil", "Tanvi", "Uday", "Vidya", "Vikram", "Yamini", "Zoya", "Meher", "Ishaan", "Ritika", "Kabir", "Sneha", "Tarun", "Naina"];
const LAST = ["Agarwal", "Bhatt", "Chawla", "Desai", "Iyer", "Joshi", "Kapoor", "Khanna", "Malhotra", "Mehta", "Nair", "Patel", "Rao", "Reddy", "Sethi", "Shah", "Sharma", "Singh", "Sinha", "Trivedi", "Varma", "Verma", "Yadav", "Bose", "Menon"];
const combos = shuffle(FIRST.flatMap((f) => LAST.map((l) => [f, l]))).slice(0, 100);
const SPECIAL = { 7: ["Zoë Müller", "zoe.muller"], 21: ["प्रिया शर्मा", "priya.sharma.hi"], 40: ["José Álvarez", "jose.alvarez"], 63: ["Aarav O'Neil", "aarav.oneil"] };
const NICHES = ["Skincare", "Skincare", "Skincare", "Makeup", "Haircare", "Wellness", "Skincare", "Lifestyle"];
const STD = [6000, 7500, 8000, 9000, 10000, 11000, 12000, 13500, 15000, 18000, 20000, 25000, 30000];
const DELIVERABLES = ["1 Reel and 2 Stories", "2 Reels", "1 Reel, 3 Stories and 1 Post", "1 YouTube Short", "1 Reel and 2 Stories"];

const creators = [["creator_id", "name", "email", "niche", "standard_fee", "max_fee"]];
const invites = [["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]];
const NO_HEADROOM = new Set([14, 33, 58, 77, 92]); // standard fee = approved maximum
for (let i = 1; i <= 100; i++) {
  const id = `C${String(i).padStart(3, "0")}`;
  const [first, last] = combos[i - 1];
  const [name, slug] = SPECIAL[i] ?? [`${first} ${last}`, `${first}.${last}`.toLowerCase()];
  let email = `${slug}${i % 9 === 0 ? i : ""}@example.com`;
  if (i % 31 === 0) email = email.toUpperCase();
  else if (i % 23 === 0) email = email.replace("@", "+glowleaf@");
  let std = pick(STD), max = round500(std * 1.4);
  if (NO_HEADROOM.has(i)) max = std;
  if (i === 50) { std = 90000; max = 130000; }
  creators.push([id, name, email, NICHES[i % NICHES.length], std, max]);
  invites.push([`INV-${String(i).padStart(3, "0")}`, id, "Glow Serum Launch", DELIVERABLES[i % DELIVERABLES.length], `2026-12-${String(10 + (i % 19))}`, "manager@example.com"]);
}

const wb = new ExcelJS.Workbook();
for (const [name, rows] of [["Creators", creators], ["Invitations", invites]]) {
  const ws = wb.addWorksheet(name);
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 26));
}
await wb.xlsx.writeFile("test-data/Glowleaf_Input_100_Influencers.xlsx");
console.log(`creators: ${creators.length - 1}, invitations: ${invites.length - 1}`);
