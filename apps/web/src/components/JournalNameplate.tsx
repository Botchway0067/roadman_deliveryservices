import Link from "next/link";

export function JournalNameplate({ edition = "December 2026" }: { edition?: string }) {
  return (
    <header className="journal-nameplate">
      <span className="journal-nameplate-side">Accra, Ghana</span>
      <Link href="/blog" className="journal-nameplate-title">The RoadMan Journal</Link>
      <span className="journal-nameplate-side journal-nameplate-side-right">{edition}</span>
    </header>
  );
}
