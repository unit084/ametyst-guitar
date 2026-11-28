/**
 * Device definitions. Control names follow the manufacturer's manual / product
 * page given above each device (checked 2026-11-28). Knobs use a 0–10 scale:
 * where no numbers are printed it means the position from MIN to MAX.
 * `verified: true` only where that source is the manufacturer's own document.
 * Control ids are part of saved data and Claude prompts — do not rename them.
 */
export type Control =
  | { id: string; label: string; kind: "knob"; min: number; max: number; step: number }
  | { id: string; label: string; kind: "switch"; options: string[] };

export type DeviceKind = "guitar" | "pedal" | "amp";

export type DeviceDef = {
  id: string;
  kind: DeviceKind;
  brand: string;
  model: string;
  category?: string;
  controls: Control[];
  verified: boolean;
  look: { color: string; style: "compact-pedal" | "amp" | "guitar" | "generic" };
};

const knob = (id: string, label: string): Control => ({ id, label, kind: "knob", min: 0, max: 10, step: 0.5 });
const sw = (id: string, label: string, options: string[]): Control => ({ id, label, kind: "switch", options });

const pedal = (
  id: string,
  brand: string,
  model: string,
  category: string,
  color: string,
  controls: Control[],
  verified = true,
): DeviceDef => ({ id, kind: "pedal", brand, model, category, controls, verified, look: { color, style: "compact-pedal" } });

const amp = (id: string, brand: string, model: string, category: string, color: string, controls: Control[]): DeviceDef => ({
  id,
  kind: "amp",
  brand,
  model,
  category,
  controls,
  verified: true,
  look: { color, style: "amp" },
});

/** Typical wiring of a pickup layout, not one particular instrument. */
const guitar = (id: string, model: string, color: string, pickups: string[]): DeviceDef => ({
  id,
  kind: "guitar",
  brand: "Elektryk",
  model,
  controls: [sw("pickup", "Przetwornik", pickups), knob("volume", "Volume"), knob("tone", "Tone")],
  verified: false,
  look: { color, style: "guitar" },
});

const FIVE_WAY = ["Mostek", "Mostek+środek", "Środek", "Środek+gryf", "Gryf"];

export const CATALOG: DeviceDef[] = [
  // Pickup selector: https://www.fender.com/articles/instruments/sounds-aplenty-the-stratocaster-pickup-selector-switch
  guitar("generic-electric", "SSS (typu Strat)", "#b4552d", FIVE_WAY),
  // Same 5-way source as above.
  guitar("generic-hss", "HSS", "#2f5f8f", FIVE_WAY),
  // https://www.seymourduncan.com/blog/latest-updates/introduction-to-3-way-toggle-switches
  guitar("generic-hh", "HH (typu Les Paul)", "#a8702a", ["Gryf", "Oba", "Mostek"]),
  // https://www.seymourduncan.com/?p=5684
  guitar("generic-ss", "SS (typu Tele)", "#c9a45c", ["Mostek", "Oba", "Gryf"]),

  // https://images.static-thomann.de/pics/atg/atgdata/document/manual/147167_c_147167_v3_en_online.pdf
  amp("harley-benton-hb-20r", "Harley Benton", "HB-20R", "Tranzystorowe combo 20 W", "#1c1c1e", [
    sw("channel", "Channel", ["Clean", "Overdrive"]),
    knob("gain", "Gain"),
    knob("od-volume", "Volume (OD)"),
    knob("clean-volume", "Volume (Clean)"),
    knob("treble", "Treble"),
    knob("middle", "Middle"),
    knob("bass", "Bass"),
    knob("reverb", "Reverb"),
  ]),

  // https://static.roland.com/assets/media/pdf/DS-2_eng01_W.pdf
  pedal("boss-ds-2", "Boss", "DS-2 Turbo Distortion", "Distortion", "#e0641f", [
    knob("level", "Level"),
    knob("tone", "Tone"),
    knob("dist", "Dist"),
    sw("turbo", "Turbo", ["I", "II"]),
  ]),
  // https://static.roland.com/assets/media/pdf/CH-1_esp01_W.pdf
  pedal("boss-ch-1", "Boss", "CH-1 Super Chorus", "Chorus", "#7cc4e8", [
    knob("e-level", "E.Level"),
    knob("eq", "EQ"),
    knob("rate", "Rate"),
    knob("depth", "Depth"),
  ]),
  // https://static.roland.com/assets/media/pdf/SD-1_eng02_W.pdf
  pedal("boss-sd-1", "Boss", "SD-1 Super OverDrive", "Overdrive", "#f2c617", [
    knob("level", "Level"),
    knob("tone", "Tone"),
    knob("drive", "Drive"),
  ]),
  // https://static.roland.com/assets/media/pdf/BD-2_eng02_W.pdf
  pedal("boss-bd-2", "Boss", "BD-2 Blues Driver", "Overdrive", "#2f6fc4", [
    knob("level", "Level"),
    knob("tone", "Tone"),
    knob("gain", "Gain"),
  ]),
  // https://images.static-thomann.de/pics/atg/atgdata/document/manual/102371_ds1_e4.pdf (BOSS manual)
  pedal("boss-ds-1", "Boss", "DS-1 Distortion", "Distortion", "#f08a1d", [
    knob("tone", "Tone"),
    knob("level", "Level"),
    knob("dist", "Dist"),
  ]),
  // https://static.roland.com/assets/media/pdf/MT-2_eng01_W.pdf
  pedal("boss-mt-2", "Boss", "MT-2 Metal Zone", "Distortion", "#3b3d42", [
    knob("level", "Level"),
    knob("high", "High"),
    knob("low", "Low"),
    knob("middle", "Middle"),
    knob("mid-freq", "Mid Freq"),
    knob("dist", "Dist"),
  ]),
  // https://static.roland.com/assets/media/pdf/DD-8_eng02_W.pdf
  pedal("boss-dd-8", "Boss", "DD-8 Digital Delay", "Delay", "#e9e6dc", [
    knob("e-level", "E.Level"),
    knob("feedback", "Feedback"),
    knob("time", "Time"),
    sw("mode", "Mode", ["ANALOG", "STANDARD", "TAPE", "WARM", "REVERSE", "+RV", "SHIM", "MOD", "WARP", "GLT", "LOOP"]),
  ]),
  // https://static.roland.com/assets/media/pdf/RV-6_eng01_W.pdf
  pedal("boss-rv-6", "Boss", "RV-6 Reverb", "Reverb", "#9aa4ad", [
    knob("e-level", "E.Level"),
    knob("tone", "Tone"),
    knob("time", "Time"),
    sw("mode", "Mode", ["ROOM", "HALL", "PLATE", "SPRING", "MODULATE", "+DELAY", "SHIMMER", "DYNAMIC"]),
  ]),
  // https://www.ibanez.com/usa/products/detail/ts9_99.html
  pedal("ibanez-ts9", "Ibanez", "TS9 Tube Screamer", "Overdrive", "#2e9e5b", [
    knob("drive", "Drive"),
    knob("tone", "Tone"),
    knob("level", "Level"),
  ]),
  // Retailer only (manufacturer sites unreachable): https://guitarcenter.com/ProCo/RAT2-Distortion-Pedal.gc
  pedal(
    "proco-rat2",
    "ProCo",
    "RAT2",
    "Distortion",
    "#222224",
    [knob("distortion", "Distortion"), knob("filter", "Filter"), knob("volume", "Volume")],
    false,
  ),
  // https://www.ehx.com/products/big-muff-pi/
  pedal("ehx-big-muff-pi", "Electro-Harmonix", "Big Muff Pi", "Fuzz", "#c9c6bb", [
    knob("volume", "Volume"),
    knob("tone", "Tone"),
    knob("sustain", "Sustain"),
  ]),
  // https://jimdunlop.com/content/manuals/M101GLD.pdf
  pedal("mxr-phase-90", "MXR", "Phase 90", "Phaser", "#ee7b1a", [knob("speed", "Speed")]),
  // https://www.adorama.com/col/productManuals/JDGCB95F.pdf — treadle only; the knob models its position.
  pedal("dunlop-cry-baby", "Dunlop", "Cry Baby GCB95", "Wah", "#26262a", [knob("position", "Pozycja pedału")]),
  // https://www.ehx.com/wp-content/uploads/2021/01/holy-grail-nano-manual.pdf
  pedal("ehx-holy-grail", "Electro-Harmonix", "Holy Grail", "Reverb", "#d7d9dc", [
    knob("reverb", "Reverb"),
    sw("type", "Typ", ["SPRING", "HALL", "FLERB"]),
  ]),

  // https://static.roland.com/assets/media/pdf/KTN3_reference_eng02_W.pdf
  amp("boss-katana-50-gen3", "Boss", "Katana-50 Gen 3", "Modelujące combo 50 W", "#17181b", [
    sw("amp-type", "Amp Type", ["ACOUSTIC", "CLEAN", "PUSHED", "CRUNCH", "LEAD", "BROWN"]),
    knob("gain", "Gain"),
    knob("volume", "Volume"),
    knob("bass", "Bass"),
    knob("middle", "Middle"),
    knob("treble", "Treble"),
    knob("booster", "Booster"),
    knob("mod", "Mod"),
    knob("fx", "FX"),
    knob("delay", "Delay"),
    knob("reverb", "Reverb"),
    knob("master", "Master"),
  ]),
  // https://r2.gear4music.com/media/12/121158/download_121158.pdf (Orange manual)
  amp("orange-crush-20rt", "Orange", "Crush 20RT", "Tranzystorowe combo 20 W", "#e8731c", [
    sw("channel", "Channel", ["CLEAN", "DIRTY"]),
    knob("clean-volume", "Volume (Clean)"),
    knob("gain", "Gain"),
    knob("dirty-volume", "Volume (Dirty)"),
    knob("bass", "Bass"),
    knob("middle", "Middle"),
    knob("treble", "Treble"),
    knob("reverb", "Reverb"),
  ]),
  // https://www.adorama.com/col/productManuals/FE2311000000.pdf (Fender manual)
  amp("fender-frontman-10g", "Fender", "Frontman 10G", "Tranzystorowe combo 10 W", "#202022", [
    knob("gain", "Gain"),
    sw("od", "Overdrive", ["Off", "On"]),
    knob("volume", "Volume"),
    knob("treble", "Treble"),
    knob("bass", "Bass"),
  ]),
];

export function findDef(id: string, custom: DeviceDef[]): DeviceDef | undefined {
  return CATALOG.find((d) => d.id === id) ?? custom.find((d) => d.id === id);
}

const normalise = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function searchDefs(query: string, kind: DeviceKind, custom: DeviceDef[]): DeviceDef[] {
  const q = normalise(query);
  return [...CATALOG, ...custom].filter(
    (d) => d.kind === kind && normalise(`${d.brand} ${d.model} ${d.category ?? ""}`).includes(q),
  );
}
