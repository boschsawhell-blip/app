export type BuiltInFontCategory =
  | 'Display & Poster'
  | 'Gothic & Blackletter'
  | 'Editorial Serif'
  | 'Script & Calligraphy'
  | 'Geometric & Modern'
  | 'Mono & Retro';

export type FontCategory = BuiltInFontCategory | (string & {});

export interface FontDefinition {
  id: string;
  name: string;
  category: FontCategory;
  family: string;
  weight: number;
  hasItalic: boolean;
  styleHint: string;
  isCustom?: boolean;
}

export const FONT_CATEGORIES: BuiltInFontCategory[] = [
  'Display & Poster',
  'Gothic & Blackletter',
  'Editorial Serif',
  'Script & Calligraphy',
  'Geometric & Modern',
  'Mono & Retro',
];

/**
 * Curated typography catalog. Every font uses its EXACT native Google Font weight
 * so browsers never apply ugly synthetic faux-bolding that plugs letter counters.
 */
export const FONT_CATALOG: FontDefinition[] = [
  // Display & Poster
  {
    id: 'archivo-black',
    name: 'Archivo Black',
    category: 'Display & Poster',
    family: '"Archivo Black", "Arial Black", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Heavy poster grotesk',
  },
  {
    id: 'anton',
    name: 'Anton',
    category: 'Display & Poster',
    family: '"Anton", Impact, sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Tall condensed impact',
  },
  {
    id: 'bebas-neue',
    name: 'Bebas Neue',
    category: 'Display & Poster',
    family: '"Bebas Neue", "Oswald", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Clean tall caps',
  },
  {
    id: 'oswald',
    name: 'Oswald',
    category: 'Display & Poster',
    family: '"Oswald", "Arial Narrow", sans-serif',
    weight: 700,
    hasItalic: false,
    styleHint: 'Narrow headline sans',
  },
  {
    id: 'barlow-condensed',
    name: 'Barlow Condensed',
    category: 'Display & Poster',
    family: '"Barlow Condensed", sans-serif',
    weight: 700,
    hasItalic: true,
    styleHint: 'Crisp athletic condensed',
  },
  {
    id: 'bricolage',
    name: 'Bricolage Grotesque',
    category: 'Display & Poster',
    family: '"Bricolage Grotesque", sans-serif',
    weight: 800,
    hasItalic: false,
    styleHint: 'Expressive bold sans',
  },
  {
    id: 'syne',
    name: 'Syne',
    category: 'Display & Poster',
    family: '"Syne", sans-serif',
    weight: 800,
    hasItalic: false,
    styleHint: 'Wide avant-garde display',
  },
  {
    id: 'black-ops-one',
    name: 'Black Ops One',
    category: 'Display & Poster',
    family: '"Black Ops One", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Cut stencil display',
  },
  {
    id: 'bungee',
    name: 'Bungee',
    category: 'Display & Poster',
    family: '"Bungee", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Urban signage block',
  },
  {
    id: 'bowlby-one-sc',
    name: 'Bowlby One SC',
    category: 'Display & Poster',
    family: '"Bowlby One SC", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Chunky rounded poster',
  },
  {
    id: 'righteous',
    name: 'Righteous',
    category: 'Display & Poster',
    family: '"Righteous", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Geometric retro display',
  },

  // Gothic & Blackletter
  {
    id: 'cinzel-decorative',
    name: 'Cinzel Decorative',
    category: 'Gothic & Blackletter',
    family: '"Cinzel Decorative", Georgia, serif',
    weight: 700,
    hasItalic: false,
    styleHint: 'Ornate gothic capitals',
  },
  {
    id: 'cinzel',
    name: 'Cinzel',
    category: 'Gothic & Blackletter',
    family: '"Cinzel", Georgia, serif',
    weight: 700,
    hasItalic: false,
    styleHint: 'Carved Roman serif',
  },
  {
    id: 'unifraktur',
    name: 'UnifrakturMaguntia',
    category: 'Gothic & Blackletter',
    family: '"UnifrakturMaguntia", Georgia, serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Classic blackletter',
  },
  {
    id: 'pirata-one',
    name: 'Pirata One',
    category: 'Gothic & Blackletter',
    family: '"Pirata One", Georgia, serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Sharp brutalist gothic',
  },
  {
    id: 'almendra-display',
    name: 'Almendra Display',
    category: 'Gothic & Blackletter',
    family: '"Almendra Display", Georgia, serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Calligraphic medieval',
  },

  // Editorial Serif
  {
    id: 'playfair',
    name: 'Playfair Display',
    category: 'Editorial Serif',
    family: '"Playfair Display", Georgia, serif',
    weight: 700,
    hasItalic: true,
    styleHint: 'High-contrast magazine',
  },
  {
    id: 'cormorant',
    name: 'Cormorant Garamond',
    category: 'Editorial Serif',
    family: '"Cormorant Garamond", Georgia, serif',
    weight: 700,
    hasItalic: true,
    styleHint: 'Sharp refined serif',
  },
  {
    id: 'fraunces',
    name: 'Fraunces',
    category: 'Editorial Serif',
    family: '"Fraunces", Georgia, serif',
    weight: 700,
    hasItalic: true,
    styleHint: 'Soft sculpted serif',
  },
  {
    id: 'abril-fatface',
    name: 'Abril Fatface',
    category: 'Editorial Serif',
    family: '"Abril Fatface", Georgia, serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Dramatic fat serif',
  },
  {
    id: 'bodoni-moda',
    name: 'Bodoni Moda',
    category: 'Editorial Serif',
    family: '"Bodoni Moda", Georgia, serif',
    weight: 700,
    hasItalic: true,
    styleHint: 'Luxury editorial serif',
  },
  {
    id: 'dm-serif',
    name: 'DM Serif Display',
    category: 'Editorial Serif',
    family: '"DM Serif Display", Georgia, serif',
    weight: 400,
    hasItalic: true,
    styleHint: 'Crisp modern display',
  },

  // Script & Calligraphy
  {
    id: 'great-vibes',
    name: 'Great Vibes',
    category: 'Script & Calligraphy',
    family: '"Great Vibes", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Flowing calligraphy',
  },
  {
    id: 'pinyon-script',
    name: 'Pinyon Script',
    category: 'Script & Calligraphy',
    family: '"Pinyon Script", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Slanted copperplate',
  },
  {
    id: 'alex-brush',
    name: 'Alex Brush',
    category: 'Script & Calligraphy',
    family: '"Alex Brush", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Clean brush script',
  },
  {
    id: 'allura',
    name: 'Allura',
    category: 'Script & Calligraphy',
    family: '"Allura", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Balanced cursive',
  },
  {
    id: 'herr-muellerhoff',
    name: 'Herr Von Muellerhoff',
    category: 'Script & Calligraphy',
    family: '"Herr Von Muellerhoff", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Fine vintage nib',
  },
  {
    id: 'satisfy',
    name: 'Satisfy',
    category: 'Script & Calligraphy',
    family: '"Satisfy", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Bold retro brush',
  },
  {
    id: 'pacifico',
    name: 'Pacifico',
    category: 'Script & Calligraphy',
    family: '"Pacifico", cursive',
    weight: 400,
    hasItalic: false,
    styleHint: 'Thick surf script',
  },

  // Geometric & Modern
  {
    id: 'montserrat',
    name: 'Montserrat',
    category: 'Geometric & Modern',
    family: '"Montserrat", sans-serif',
    weight: 800,
    hasItalic: true,
    styleHint: 'Wide geometric bold',
  },
  {
    id: 'outfit',
    name: 'Outfit',
    category: 'Geometric & Modern',
    family: '"Outfit", sans-serif',
    weight: 800,
    hasItalic: false,
    styleHint: 'Clean modern neo-sans',
  },
  {
    id: 'urbanist',
    name: 'Urbanist',
    category: 'Geometric & Modern',
    family: '"Urbanist", sans-serif',
    weight: 800,
    hasItalic: true,
    styleHint: 'Minimal crisp sans',
  },
  {
    id: 'manrope',
    name: 'Manrope',
    category: 'Geometric & Modern',
    family: '"Manrope", sans-serif',
    weight: 800,
    hasItalic: false,
    styleHint: 'Balanced tech sans',
  },

  // Mono & Retro
  {
    id: 'space-mono',
    name: 'Space Mono',
    category: 'Mono & Retro',
    family: '"Space Mono", monospace',
    weight: 700,
    hasItalic: true,
    styleHint: 'Editorial typewriter',
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    category: 'Mono & Retro',
    family: '"JetBrains Mono", monospace',
    weight: 700,
    hasItalic: false,
    styleHint: 'Precision monospace',
  },
  {
    id: 'orbitron',
    name: 'Orbitron',
    category: 'Mono & Retro',
    family: '"Orbitron", sans-serif',
    weight: 700,
    hasItalic: false,
    styleHint: 'Futuristic sci-fi',
  },
  {
    id: 'monoton',
    name: 'Monoton',
    category: 'Mono & Retro',
    family: '"Monoton", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Inline neon stripes',
  },
  {
    id: 'silkscreen',
    name: 'Silkscreen',
    category: 'Mono & Retro',
    family: '"Silkscreen", monospace',
    weight: 700,
    hasItalic: false,
    styleHint: 'Crisp pixel display',
  },
];

const FONT_MAP = new Map<string, FontDefinition>(FONT_CATALOG.map((f) => [f.id, f]));
const CUSTOM_FONT_MAP = new Map<string, FontDefinition>();

/**
 * Derive a clean human-readable font name from a font filename (e.g. "BebasNeue-Bold.woff2" -> "Bebas Neue").
 */
export function cleanFontDisplayName(fileName: string): string {
  const stem = fileName.replace(/\.(ttf|otf|woff2?|eot)$/i, '');
  const spaced = stem
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+(regular|bold|italic|medium|semibold|extrabold|black|light|thin|variable|vf|webfont)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return spaced || 'Custom Font';
}

/**
 * Smart rule-based classifier that automatically assigns an uploaded font to the best-fitting
 * built-in category — or proposes a new custom category if none match cleanly.
 */
export function classifyFontName(
  rawName: string
): { category: FontCategory; isNewCategory: boolean; styleHint: string } {
  // Split camelCase, underscores, hyphens, and dots so cross-word collisions
  // (e.g. "JetCodeMono" containing "demon") never misfire.
  const n = rawName
    .replace(/\.(ttf|otf|woff2?|eot)$/i, '')
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();

  if (/\b(blackletter|fraktur|gothic|medieval|old\s+english|unifraktur|pirata|cloister|chancery|dark|metal|demon|crypt|rune|viking)\b/.test(n)) {
    return { category: 'Gothic & Blackletter', isNewCategory: false, styleHint: 'Gothic custom font' };
  }
  if (/\b(script|cursive|brush|calligraph\w*|hand\w*|signature|italic|swash|pen|nib|ink|marker|vibes|allura|pacifico)\b/.test(n)) {
    return { category: 'Script & Calligraphy', isNewCategory: false, styleHint: 'Script custom font' };
  }
  if (/\b(mono\w*|code\w*|console|typewriter|terminal|courier|hack|fira\s*code|jetbrains|pixel\w*|bitmap|8bit|arcade|retro|dot|matrix|sci\s*fi|cyber\w*|orbit\w*)\b/.test(n)) {
    return { category: 'Mono & Retro', isNewCategory: false, styleHint: 'Mono / retro custom' };
  }
  if (/\b(serif\w*|garamond|caslon|baskerville|bodoni|didot|times|georgia|editorial|playfair|fraunces|merriweather|lora|crimson|slab|roman)\b/.test(n)) {
    return { category: 'Editorial Serif', isNewCategory: false, styleHint: 'Serif custom font' };
  }
  if (/\b(poster|display|impact|heavy|ultra|black|fat|condensed|compressed|banner|headline|stencil|bungee|anton|bebas|title|brutal\w*|chunky|graffiti)\b/.test(n)) {
    return { category: 'Display & Poster', isNewCategory: false, styleHint: 'Display custom font' };
  }
  if (/\b(sans|grotesk|grotesque|helvetica|inter|arial|roboto|montserrat|poppins|outfit|geometric|modern|clean|neo|minimal|futura|avenir|gotham|manrope|urbanist)\b/.test(n)) {
    return { category: 'Geometric & Modern', isNewCategory: false, styleHint: 'Modern sans custom' };
  }
  if (/\b(bubble|comic|cartoon|play|kid|fun|cute|doodle|sketch|chalk|crayon|grunge|distress\w*|horror|alien|experimental|abstract|glitch)\b/.test(n)) {
    return { category: 'Experimental & Custom', isNewCategory: true, styleHint: 'Uploaded custom style' };
  }

  return { category: 'Custom Uploads', isNewCategory: true, styleHint: 'Uploaded custom font' };
}

export function registerCustomFont(def: FontDefinition): void {
  CUSTOM_FONT_MAP.set(def.id, { ...def, isCustom: true });
}

export function unregisterCustomFont(id: string): void {
  CUSTOM_FONT_MAP.delete(id);
}

export function getAllCategories(customFonts: FontDefinition[] = []): FontCategory[] {
  const seen = new Set<string>(FONT_CATEGORIES);
  const out: FontCategory[] = [...FONT_CATEGORIES];
  for (const font of customFonts) {
    if (!seen.has(font.category)) {
      seen.add(font.category);
      out.push(font.category);
    }
  }
  return out;
}

export function getFontDefinition(id: string): FontDefinition {
  return CUSTOM_FONT_MAP.get(id) ?? FONT_MAP.get(id) ?? FONT_CATALOG[0];
}

export function getFontSpec(id: string): { family: string; weight: number; hasItalic: boolean } {
  const def = getFontDefinition(id);
  return { family: def.family, weight: def.weight, hasItalic: def.hasItalic };
}
