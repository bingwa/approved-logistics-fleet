// Vehicles drawn as what they are on a Kenyan road: a box lorry, or a 14-seater matatu with
// its yellow band. Fixed colours, like a photo, so they read the same in light and dark.
function Wheel({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="#1e293b" />
      <circle cx={x} cy={y} r={r * 0.58} fill="#cbd5e1" />
      <circle cx={x} cy={y} r={r * 0.22} fill="#475569" />
    </>
  );
}

function TruckArt() {
  return (
    <>
      <path d="M8 45h108v5H8z" fill="#334155" />
      <rect x="5" y="8" width="78" height="37" rx="2" fill="#f1f5f9" stroke="#94a3b8" />
      <path d="M5.5 12.5h77" stroke="#cbd5e1" />
      <path d="M18 13v28M31 13v28M44 13v28M57 13v28M70 13v28" stroke="#dbe3ec" strokeWidth="1.4" />
      <path d="M6 42.2h76" stroke="#ef4444" strokeWidth="2.6" strokeDasharray="6 6" />
      <path d="M12 42.2h70" stroke="#ffffff" strokeWidth="2.6" strokeDasharray="6 6" />
      <path d="M86 47V20q0-4 4-4h15q3.6 0 5 3.4L116 33q1.4 2.4 1.4 5v9z" fill="#2563eb" stroke="#1e40af" />
      <path d="M92 21h12.2q1.6 0 2.3 1.5L111 33H92z" fill="#bfdbfe" stroke="#1e40af" />
      <path d="M96 32l5-10.500M100.500 32l3.500-7.500" stroke="#eff6ff" strokeWidth="1.4" />
      <path d="M90 34v11.500M104 34v11.500" stroke="#1e40af" strokeWidth=".9" />
      <path d="M93 37.500h4" stroke="#dbeafe" strokeWidth="1.600" strokeLinecap="round" />
      <path d="M112.500 24v7" stroke="#1e293b" strokeWidth="2.400" strokeLinecap="round" />
      <rect x="112.500" y="38" width="5" height="4" rx="1.200" fill="#fde047" />
      <path d="M108 46h11.500v4H108z" fill="#1e293b" />
      <Wheel x={24} y={50} r={8.5} />
      <Wheel x={43} y={50} r={8.5} />
      <Wheel x={99} y={50} r={8.5} />
    </>
  );
}

function MatatuArt() {
  return (
    <>
      <path d="M20 11h58M24 11v3.500M49 11v3.500M74 11v3.500" stroke="#475569" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M7 48V21q0-7 7-7h70q6 0 10.500 4L109 31q8 1.800 10.500 5 1.500 2 1.500 6v6z" fill="#ffffff" stroke="#94a3b8" />
      <path d="M7.500 32.500h102.700q6.300 1.500 8.600 3.800.8.900 1.200 2.700H7.500z" fill="#facc15" />
      <path d="M7.500 32.500h102.700M7.500 39H120" stroke="#eab308" strokeWidth=".7" />
      <path d="M12 18.500h15v11H12zM30 18.500h17v11H30zM50 18.500h17v11H50z" fill="#334155" />
      <path d="M70 18.500h14q4 0 7 2.700l9 8.300H70z" fill="#334155" />
      <path d="M16 28l5-8M34 28l5-8M54 28l5-8M75 28l5-8" stroke="#94a3b8" strokeWidth="1.500" />
      <path d="M95.500 20.500l10.500 9.700" stroke="#bfdbfe" strokeWidth="2.200" strokeLinecap="round" />
      <path d="M48.500 17v29M68.500 17v29M87 30v16" stroke="#94a3b8" strokeWidth=".9" />
      <path d="M62 42h4M72 42h4" stroke="#64748b" strokeWidth="1.600" strokeLinecap="round" />
      <path d="M93 27.500v3.500" stroke="#1e293b" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M113 37.500l6 1.500v3.500h-5z" fill="#fef9c3" stroke="#94a3b8" strokeWidth=".7" />
      <rect x="6.500" y="40" width="3" height="5" rx="1" fill="#ef4444" />
      <path d="M6 46.500h116v3q0 1.500-1.500 1.500H7.500Q6 51 6 49.500z" fill="#475569" />
      <Wheel x={27} y={50} r={8} />
      <Wheel x={101} y={50} r={8} />
    </>
  );
}

export const vehicleKindName = (type?: string | null) => (type === "MATATU" ? "Matatu" : "Truck");

// Decorative by default, because the vehicle's type is written beside it; pass a label where it is not.
export function VehicleArt({ type, size = "sm", label }: { type?: string | null; size?: "sm" | "md" | "lg"; label?: string }) {
  return (
    <span className="vehicle-art" data-size={size} data-kind={type === "MATATU" ? "matatu" : "truck"}>
      <svg viewBox="0 0 126 62" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <ellipse cx="63" cy="58.500" rx="56" ry="2.400" fill="#0f172a" opacity=".16" />
        {type === "MATATU" ? <MatatuArt /> : <TruckArt />}
      </svg>
    </span>
  );
}
