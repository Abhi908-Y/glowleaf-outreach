import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import { KnitDefs, Leaf } from "@/components/Art";
import { cfg } from "@/lib/config";
import { gmailAccount } from "@/lib/gmail";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta" });

export const metadata: Metadata = {
  title: "Glowleaf Influencer Program",
  description: "Upload a creator roster. Offers go out, replies are handled within fee limits, and the manager gets one summary.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const gmail = cfg.mailMode() === "live" ? await gmailAccount() : undefined;
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        <KnitDefs />
        <header className="top">
          {gmail === null && (
            <div className="modebar warn"><b>GMAIL NOT CONNECTED</b> No email can be sent or read until a Gmail account is connected. <Link href="/connect">Connect Gmail →</Link></div>
          )}
          {gmail && <div className="modebar live"><b>LIVE</b> Real emails go out from {gmail.email} and replies are read from it.</div>}
          <div className="wrap">
            <nav className="nav">
              <Link href="/" className="brand">
                <Leaf className="brand-leaf" /> Glowleaf Influencer Program
              </Link>
              <div className="nav-links">
                <Link className="plain" href="/#how">How it runs</Link>
                <Link className="plain" href="/campaigns">Campaigns</Link>
                <Link className="plain" href="/connect">Gmail</Link>
                <Link href="/campaigns/new" className="btn ghost small">Run campaign</Link>
              </div>
            </nav>
          </div>
        </header>
        {children}
        <footer className="foot">
          <div className="wrap">
            <Link href="/" className="brand"><Leaf className="brand-leaf" /> Glowleaf Influencer Program</Link>
            <span>Fees follow fixed rules and the approved maximum is never exceeded. AI only reads replies and drafts wording.</span>
            <span><Link href="/connect">Gmail</Link> · <a href="/api/template">Template</a></span>
          </div>
        </footer>
      </body>
    </html>
  );
}
