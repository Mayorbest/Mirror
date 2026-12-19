"use client";

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const selectClass = "min-h-12 rounded-[10px] border border-stroke bg-white px-3 text-[15px]";

/** Day / month / year pickers. value and onChange use "YYYY-MM-DD"; check ageFrom() for completeness. */
export function DobInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [y, m, d] = value ? value.split("-") : ["", "", ""];
  const thisYear = new Date().getFullYear();
  // Partial dates are kept as "YYYY--DD" etc. so each picker remembers its choice.
  const set = (yy: string, mm: string, dd: string) => onChange(`${yy}-${mm}-${dd}`);

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-bold tracking-wide">DATE OF BIRTH</legend>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1">
          <span className="text-xs text-muted">Day</span>
          <select className={selectClass} value={d} onChange={(e) => set(y, m, e.target.value)}>
            <option value="" />
            {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((v) => <option key={v} value={v}>{Number(v)}</option>)}
          </select>
        </label>
        <label className="flex flex-[2] flex-col gap-1">
          <span className="text-xs text-muted">Month</span>
          <select className={selectClass} value={m} onChange={(e) => set(y, e.target.value, d)}>
            <option value="" />
            {months.map((name, i) => <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>)}
          </select>
        </label>
        <label className="flex flex-[1.4] flex-col gap-1">
          <span className="text-xs text-muted">Year</span>
          <select className={selectClass} value={y} onChange={(e) => set(e.target.value, m, d)}>
            <option value="" />
            {Array.from({ length: 100 }, (_, i) => String(thisYear - i)).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
      <span className="text-xs text-muted">Never shown on your profile.</span>
    </fieldset>
  );
}

/** Whole years from a "YYYY-MM-DD" string, or null if incomplete. */
export function ageFrom(dob: string): number | null {
  const [y, m, d] = dob.split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}
