// Fix clearly ungrammatical English guide titles built from raw search keywords
// (e.g. "Is portable heater for bedroom worth it?" -> "Is a portable heater for a bedroom worth it?").
const DET = "(?:a|an|the|your|my|our|their|his|her|its|this|that|these|those|any|some|each|every)";
const ROOMS = "bedroom|bathroom|kitchen|closet|garage|apartment|office|patio|nursery|basement|dorm|living room|laundry room|dorm room|small room|small space";
const PREDICATE = "worth|safe|good|bad|better|enough|effective|necessary|ok|okay|fine|reliable|dangerous|quiet|loud|expensive|cheap|septic|dishwasher|food|pet|hard|easy|designed|made|meant|supposed|suitable|useful|healthy|toxic|harmful|bad";

function article(word) {
  const w = String(word || "").toLowerCase();
  if (/^(uv|usb|led|lcd|ac|hvac|hd|hour|honest|heir)/.test(w)) return /^(uv|usb|led|lcd|ac|hour|honest|heir)/.test(w) ? "a" : "an";
  if (/^(uni|use|user|euro|one)/.test(w)) return "a";
  return /^[aeiou]/.test(w) ? "an" : "a";
}
function pluralHead(phrase) {
  const last = phrase.trim().split(/\s+/).pop() || "";
  return /s$/i.test(last) && !/(ss|us|is|ics)$/i.test(last);
}

export function grammarTitle(input) {
  let t = String(input || "").replace(/\s+/g, " ").trim();
  if (!t) return t;
  // compound modifiers
  t = t.replace(/\b(plug|built|wall|clamp|clip|stick|slip|fold|drop) in\b/gi, "$1-in");
  t = t.replace(/\b(no|easy|quick) install\b/gi, "$1-install");
    // "for bedroom" -> "for a bedroom"; "for home" -> "for your home"
  t = t.replace(new RegExp(`\\bfor (${ROOMS})\\b`, "gi"), (m, room) => `for ${article(room)} ${room}`);
  t = t.replace(/\bfor home(?=$|[?!:,.;])/gi, (m, off) => {
    const next = t.slice(off + m.length).trim().split(/\s+/)[0] || "";
    const prev = t.slice(0, off).trim().split(/\s+/).pop() || "";
    const titled = /^[A-Z]/.test(prev) && (!next || /^[A-Z]/.test(next) || /^[?!:,.;]/.test(next));
    return titled ? "for Your Home" : "for your home";
  });
  t = t.replace(/\b(bedroom|bathroom|kitchen|closet|garage)\s+room\b/gi, "$1");
  // "How to ...?" is not a question
  if (/^how (?:to|often|long|much|many)\b/i.test(t)) t = t.replace(/\s*\?+$/, "");
  // Missing article after Is/Does/Can/Should/Was + singular subject
  t = t.replace(new RegExp(`^(Is|Does|Can|Should|Was|Would)\\s+(?!${DET}\\b)(.+)$`, "i"), (m, aux, rest) => {
    const sm = rest.match(new RegExp(`^(.+?)\\s+(?:${PREDICATE})\\b`, "i"));
    if (!sm) return m;
    const subj = sm[1].trim();
    if (!subj || pluralHead(subj) || /\b(and|or|vs\.?)\b/i.test(subj)) return m;
    if (/^(there|it|this|that)\b/i.test(subj)) return m;
    return `${aux} ${article(subj)} ${rest}`;
  });
  return t;
}

export function titleLooksBroken(input) {
  return grammarTitle(input) !== String(input || "").replace(/\s+/g, " ").trim();
}
