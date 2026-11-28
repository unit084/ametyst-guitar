import { findDef, type DeviceDef } from "./catalog";
import { movePedal, type ChainItem, type Rig } from "./rig";

/**
 * Pedal-order advisor (Task 24): the classic chain, as a recommendation.
 * tuner → filter/wah → compressor → pitch/octave → overdrive → distortion →
 * fuzz → modulation → delay → reverb → volume/looper. Well-known exceptions
 * (fuzz before wah, wah after the drive, volume before or after the drive)
 * are notes, not rules. Devices we cannot place keep their slot.
 */
export type PedalClass =
  | "tuner"
  | "filter"
  | "compressor"
  | "pitch"
  | "overdrive"
  | "distortion"
  | "fuzz"
  | "modulation"
  | "delay"
  | "reverb"
  | "volume"
  | "looper"
  | "unknown";

const RANK: Record<Exclude<PedalClass, "unknown">, number> = {
  tuner: 0,
  filter: 1,
  compressor: 2,
  pitch: 3,
  overdrive: 4,
  distortion: 5,
  fuzz: 6,
  modulation: 7,
  delay: 8,
  reverb: 9,
  volume: 10,
  looper: 11,
};

export const CLASS_LABEL: Record<PedalClass, string> = {
  tuner: "stroik",
  filter: "wah / filtr",
  compressor: "kompresor",
  pitch: "oktawer / pitch",
  overdrive: "overdrive",
  distortion: "distortion",
  fuzz: "fuzz",
  modulation: "modulacja",
  delay: "delay",
  reverb: "pogłos",
  volume: "głośność",
  looper: "looper",
  unknown: "nie wiem, gdzie to wpiąć",
};

// Whole words or phrases (after folding diacritics), checked in this order:
// the more specific names first ("big muff" before "muff"-less drives).
const SYNONYMS: [Exclude<PedalClass, "unknown">, string[]][] = [
  ["tuner", ["tuner", "stroik", "tuning"]],
  ["looper", ["looper", "loop station", "petla nagrywajaca"]],
  ["volume", ["volume pedal", "volume", "glosnosc", "pedal glosnosci", "expression"]],
  ["fuzz", ["fuzz", "big muff", "muff", "fuzz face", "tone bender"]],
  ["filter", ["wah", "wah wah", "kaczka", "envelope", "envelope filter", "auto wah", "autowah", "filter", "filtr", "talk box"]],
  ["compressor", ["compressor", "comp", "kompresor", "sustainer", "limiter"]],
  ["pitch", ["octave", "octaver", "oktawer", "oktawa", "pitch", "pitch shifter", "harmonizer", "whammy"]],
  ["distortion", ["distortion", "dist", "metal", "metal zone", "rat", "zniekształcenie", "znieksztalcenie"]],
  ["overdrive", ["overdrive", "od", "drive", "przester", "tube screamer", "screamer", "blues driver", "boost", "booster", "klon"]],
  ["modulation", ["chorus", "phaser", "phase", "flanger", "tremolo", "vibrato", "uni vibe", "univibe", "rotary", "leslie", "modulation", "modulacja"]],
  ["delay", ["delay", "echo", "opoznienie", "tape echo"]],
  ["reverb", ["reverb", "poglos", "hall", "spring reverb", "shimmer"]],
];

function fold(s: string): string {
  return ` ${s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

/** Class from free text (a category or a device name), PL or EN. */
export function classifyText(text: string): PedalClass {
  const t = fold(text);
  if (t.trim() === "") return "unknown";
  for (const [cls, words] of SYNONYMS) {
    if (words.some((w) => t.includes(` ${fold(w).trim()} `))) return cls;
  }
  return "unknown";
}

function classOfDef(def: DeviceDef | undefined): PedalClass {
  if (!def) return "unknown";
  const byCategory = classifyText(def.category ?? "");
  return byCategory !== "unknown" ? byCategory : classifyText(`${def.brand} ${def.model}`);
}

export function classOf(deviceId: string, rig: Rig): PedalClass {
  return classOfDef(findDef(deviceId, rig.custom));
}

/** One sentence on why a pedal sits where it does, mentioning only what the chain has. */
function reasonFor(cls: PedalClass, has: (c: PedalClass) => boolean): string {
  const drive = has("overdrive") || has("distortion") || has("fuzz");
  switch (cls) {
    case "overdrive":
      return has("distortion") || has("fuzz")
        ? "Przed mocniejszym przesterem: lekki drive popycha następne pedały jak boost."
        : "Tu powstaje przester — przed modulacją i efektami przestrzennymi.";
    case "distortion":
      return has("overdrive") ? "Po overdrivie: tu powstaje główny przester." : "Tu powstaje przester — przed modulacją i efektami przestrzennymi.";
    case "fuzz":
      return has("overdrive") || has("distortion")
        ? "Po przesterach: fuzz jest najgrubszy, więc zamyka sekcję przesterów."
        : "Tu powstaje przester — przed modulacją i efektami przestrzennymi.";
    case "modulation":
      return drive
        ? "Za przesterem: chorus czy phaser modulują już gotowy, przesterowany dźwięk."
        : "Przed delayem i pogłosem: modulowany dźwięk dopiero potem dostaje echo i przestrzeń.";
    default:
      return WHY[cls];
  }
}

const WHY: Record<PedalClass, string> = {
  tuner: "Na początku: dostaje czysty sygnał prosto z gitary, więc stroi najdokładniej.",
  filter: "Wcześnie w łańcuchu: wah najlepiej reaguje na czysty, pełny sygnał gitary.",
  compressor: "Przed przesterem: wyrównuje dynamikę gry, zanim sygnał trafi do przesterów.",
  pitch: "Przed przesterem: oktawer i pitch shifter śledzą tylko czysty, pojedynczy dźwięk.",
  overdrive: "Przed mocniejszym przesterem: lekki drive popycha następne pedały jak boost.",
  distortion: "Po overdrivie: tu powstaje główny przester.",
  fuzz: "Po przesterach: fuzz jest najgrubszy, więc stoi na końcu sekcji przesterów.",
  modulation: "Za przesterem: chorus czy phaser modulują już gotowy, przesterowany dźwięk.",
  delay: "Za modulacją: powtórzenia echa odtwarzają cały dźwięk razem z efektami.",
  reverb: "Na końcu: pogłos to „pomieszczenie”, w którym gra cały łańcuch.",
  volume: "Za przesterem: ścisza całość, nie zmieniając ilości przesteru.",
  looper: "Na samym końcu: nagrywa i odtwarza gotowe brzmienie.",
  unknown: "Nie wiem, gdzie to wpiąć: zostaje tam, gdzie jest teraz.",
};

/** Amps whose manual we checked. HB-20R: INPUT, AUX IN, PHONES, LINE OUT — no send/return. */
const AMP_HAS_LOOP: Record<string, boolean> = { "harley-benton-hb-20r": false };

export type AdvisedPedal = ChainItem & { cls: PedalClass; reason: string; from: number; to: number };
export type OrderAdvice = { ok: boolean; current: AdvisedPedal[]; recommended: AdvisedPedal[]; notes: string[]; okReason: string };

/**
 * Stable sort by class; pedals we cannot classify keep their slot. Equal
 * classes keep their relative order.
 */
export function adviseOrder(rig: Rig): OrderAdvice {
  const items = rig.pedals.map((p, i) => ({ ...p, cls: classOf(p.deviceId, rig), from: i }));
  const knownSlots = items.filter((p) => p.cls !== "unknown").map((p) => p.from);
  const sortedKnown = items
    .filter((p) => p.cls !== "unknown")
    .sort((a, b) => RANK[a.cls as keyof typeof RANK] - RANK[b.cls as keyof typeof RANK] || a.from - b.from);
  const order = [...items];
  knownSlots.forEach((slot, k) => (order[slot] = sortedKnown[k]));

  const toIndex = new Map(order.map((p, i) => [p.deviceId, i]));
  const has = (c: PedalClass) => items.some((p) => p.cls === c);
  const advised = (p: (typeof items)[number]): AdvisedPedal => ({
    deviceId: p.deviceId,
    enabled: p.enabled,
    cls: p.cls,
    reason: reasonFor(p.cls, has),
    from: p.from,
    to: toIndex.get(p.deviceId)!,
  });

  const notes: string[] = [];
  if (has("fuzz") && has("filter")) {
    notes.push("Wyjątek: klasyczny fuzz (np. typu Fuzz Face) często lepiej brzmi przed kaczką (wah) — jeśli razem brzmią dziwnie albo piszczą, spróbuj fuzza na samym początku.");
  }
  if (has("filter") && (has("overdrive") || has("distortion") || has("fuzz"))) {
    notes.push("Wariant: wah za przesterem też się stosuje — efekt jest ostrzejszy i bardziej „wokalny”. Zalecenie stawia go przed przesterem, bo tak brzmi łagodniej.");
  }
  if (has("volume")) {
    notes.push("Pedał głośności przed przesterem działa jak gałka Volume w gitarze (zmienia ilość przesteru), a za nim ścisza całość bez zmiany barwy — oba miejsca są dobre, zależy, czego chcesz.");
  }
  if ((has("delay") || has("reverb")) && AMP_HAS_LOOP[rig.ampId] === false) {
    notes.push(
      "HB-20R nie ma pętli efektów, więc delay i pogłos stoją na końcu łańcucha, przed wejściem wzmacniacza. Jeśli przester bierzesz z kanału Overdrive wzmacniacza, echo i pogłos przesterują się razem z sygnałem — czystsze powtórzenia daje kanał Clean i przester z pedału.",
    );
  }

  const ok = order.every((p, i) => p.from === i);
  const okReason = ok ? okText(items.map((p) => p.cls)) : "";
  return { ok, current: items.map(advised), recommended: order.map(advised), notes, okReason };
}

function okText(classes: PedalClass[]): string {
  const known = classes.filter((c) => c !== "unknown");
  if (known.length < 2) return "Jeden pedał w łańcuchu — nie ma czego przestawiać.";
  if (known.includes("modulation") && known.some((c) => c === "overdrive" || c === "distortion" || c === "fuzz")) {
    return "Przester stoi przed modulacją, więc chorus moduluje już gotowy, przesterowany dźwięk — tak gra się najczęściej.";
  }
  return "Pedały stoją w klasycznej kolejności: od kształtowania sygnału, przez przester, po efekty przestrzenne.";
}

/** Rig with its pedals in `ids` order (on/off kept). Same rig if `ids` does not match its pedals. */
export function applyOrder(rig: Rig, ids: string[]): Rig {
  const current = rig.pedals.map((p) => p.deviceId);
  if (ids.length !== current.length || ids.some((id) => !current.includes(id))) return rig;
  let r = rig;
  ids.forEach((id, i) => {
    const at = r.pedals.findIndex((p) => p.deviceId === id);
    if (at !== i) r = movePedal(r, at, i);
  });
  return r;
}

/** A question for the Claude tab with the current chain spelled out (the son sends it himself). */
export function nextGearQuestion(rig: Rig): string {
  const name = (id: string) => {
    const d = findDef(id, rig.custom);
    return d ? `${d.brand} ${d.model}` : id;
  };
  const chain = [name(rig.guitarId), ...rig.pedals.map((p) => name(p.deviceId) + (p.enabled ? "" : " (wyłączony)")), name(rig.ampId)];
  return `Mój łańcuch: ${chain.join(" → ")}. Co warto dokupić dalej i gdzie to wpiąć?`;
}
