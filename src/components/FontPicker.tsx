import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, ChevronDown, Plus, Search, Trash2, Upload } from 'lucide-react';
import {
  FONT_CATALOG,
  classifyFontName,
  cleanFontDisplayName,
  getAllCategories,
  getFontDefinition,
  registerCustomFont,
  unregisterCustomFont,
  type FontCategory,
  type FontDefinition,
} from '../lib/fonts';

interface FontPickerProps {
  id?: string;
  label: string;
  value: string;
  sampleText?: string;
  customFonts?: FontDefinition[];
  onAddCustomFont?: (font: FontDefinition) => void;
  onRemoveCustomFont?: (fontId: string) => void;
  onChange: (nextFontId: string) => void;
}

interface PendingUpload {
  name: string;
  familyName: string;
  arrayBuffer: ArrayBuffer;
  suggestedCategory: FontCategory;
  isNewCategory: boolean;
  styleHint: string;
  categoryMode: 'existing' | 'new';
  selectedCategory: FontCategory;
  customCategoryName: string;
}

function toShortCategoryLabel(cat: FontCategory): string {
  switch (cat) {
    case 'Display & Poster':
      return 'Display';
    case 'Gothic & Blackletter':
      return 'Gothic';
    case 'Editorial Serif':
      return 'Serif';
    case 'Script & Calligraphy':
      return 'Script';
    case 'Geometric & Modern':
      return 'Sans';
    case 'Mono & Retro':
      return 'Mono';
    default:
      return cat.length > 12 ? `${cat.slice(0, 11)}…` : cat;
  }
}

export function FontPicker({
  id = 'font-picker',
  label,
  value,
  sampleText,
  customFonts = [],
  onAddCustomFont,
  onRemoveCustomFont,
  onChange,
}: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FontCategory | 'All'>('All');
  const [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allFonts = useMemo(() => [...customFonts, ...FONT_CATALOG], [customFonts]);
  const allCategories = useMemo(() => getAllCategories(customFonts), [customFonts]);
  const selected = useMemo(() => {
    return customFonts.find((f) => f.id === value) ?? getFontDefinition(value);
  }, [value, customFonts]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPendingUpload(null);
        setUploadError(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPendingUpload(null);
        setUploadError(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    const timer = setTimeout(() => searchRef.current?.focus(), 20);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(timer);
    };
  }, [open]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const categories = activeCategory === 'All' ? allCategories : [activeCategory];
    return categories
      .map((cat) => {
        const items = allFonts.filter((f) => {
          if (f.category !== cat) return false;
          if (!q) return true;
          return (
            f.name.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q) ||
            f.styleHint.toLowerCase().includes(q)
          );
        });
        return { category: cat, items };
      })
      .filter((g) => g.items.length > 0);
  }, [query, activeCategory, allCategories, allFonts]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
      setUploadError('Please upload a .ttf, .otf, .woff, or .woff2 font file.');
      return;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const displayName = cleanFontDisplayName(file.name);
      const result = classifyFontName(file.name);
      const uniqueFamily = `FormeCustom_${displayName.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now()}`;

      setPendingUpload({
        name: displayName,
        familyName: uniqueFamily,
        arrayBuffer,
        suggestedCategory: result.category,
        isNewCategory: result.isNewCategory,
        styleHint: result.styleHint,
        categoryMode: result.isNewCategory ? 'new' : 'existing',
        selectedCategory: result.isNewCategory ? 'Display & Poster' : result.category,
        customCategoryName: result.isNewCategory ? result.category : '',
      });
    } catch {
      setUploadError('Could not read that font file.');
    }
  };

  const handleConfirmUpload = async () => {
    if (!pendingUpload) return;
    setUploadError(null);

    const finalCategory =
      pendingUpload.categoryMode === 'new'
        ? pendingUpload.customCategoryName.trim() || 'Custom Uploads'
        : pendingUpload.selectedCategory;

    try {
      const fontFace = new FontFace(pendingUpload.familyName, pendingUpload.arrayBuffer);
      await fontFace.load();
      document.fonts.add(fontFace);

      const newId = `custom-${Date.now()}`;
      const def: FontDefinition = {
        id: newId,
        name: pendingUpload.name.trim() || 'Custom Font',
        category: finalCategory,
        family: `"${pendingUpload.familyName}", sans-serif`,
        weight: 400,
        hasItalic: false,
        styleHint: pendingUpload.styleHint,
        isCustom: true,
      };
      registerCustomFont(def);
      onAddCustomFont?.(def);
      onChange(newId);
      setActiveCategory('All');
      setPendingUpload(null);
      setOpen(false);
    } catch {
      setUploadError('This font file could not be loaded by your browser.');
    }
  };

  const handleRemove = (e: React.MouseEvent, fontId: string) => {
    e.stopPropagation();
    unregisterCustomFont(fontId);
    onRemoveCustomFont?.(fontId);
    if (value === fontId) {
      onChange(FONT_CATALOG[0].id);
    }
  };

  const previewWord = (sampleText || '').trim().split('\n')[0]?.slice(0, 14) || 'Forme';

  return (
    <div ref={rootRef} className="relative space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-[13px] font-medium text-[#2b322e]">
          {label}
        </label>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setTimeout(() => fileInputRef.current?.click(), 10);
          }}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#166534] transition-colors hover:bg-[#eef5ef]"
        >
          <Upload className="h-3 w-3" aria-hidden="true" />
          <span>Upload font</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload custom font file"
      />

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-full items-center justify-between gap-3 rounded-lg border border-[#d9ded7] bg-white px-3 text-left transition-colors hover:border-[#aeb6ad] focus-visible:border-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#166534]/15"
      >
        <div className="min-w-0 flex-1">
          <div
            className="truncate text-[15px] leading-tight text-[#141816]"
            style={{ fontFamily: selected.family, fontWeight: selected.weight }}
          >
            {selected.name}
          </div>
          <div className="truncate text-[10px] font-medium tracking-wide text-[#6b746e]">
            {selected.category} · {selected.isCustom ? 'Uploaded' : selected.styleHint}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#6b746e] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Choose typeface"
          className="absolute left-0 right-0 top-full z-50 mt-2 flex max-h-[440px] flex-col overflow-hidden rounded-xl border border-[#d4dad2] bg-white shadow-[0_20px_48px_-16px_rgba(20,24,22,0.28)]"
        >
          {/* Search + Category filter strip */}
          <div className="space-y-2.5 border-b border-[#eaede8] bg-[#fafbf9] p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7c857f]"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${allFonts.length} fonts…`}
                aria-label="Search fonts"
                className="h-8 w-full rounded-md border border-[#dde2db] bg-white pl-8 pr-2.5 text-xs text-[#141816] placeholder:text-[#8b948e] focus:border-[#166534] focus:outline-none"
              />
            </div>

            <div className="flex flex-nowrap gap-1 overflow-x-auto pb-0.5" role="tablist" aria-label="Font categories">
              {(['All', ...allCategories] as const).map((cat) => {
                const active = activeCategory === cat;
                const shortLabel = cat === 'All' ? 'All' : toShortCategoryLabel(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(cat)}
                    className={`shrink-0 rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#141816] text-white'
                        : 'bg-[#eef0ec] text-[#525b56] hover:bg-[#e1e5de] hover:text-[#141816]'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline custom font upload & auto-categorization card */}
          {pendingUpload && (
            <div className="space-y-2.5 border-b border-[#d4e3d7] bg-[#f3f8f4] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-[#14532d]">Add uploaded font</p>
                <span className="text-[10px] font-medium text-[#4a6352]">
                  {pendingUpload.isNewCategory ? 'New category suggested' : 'Auto-categorized'}
                </span>
              </div>

              <input
                type="text"
                value={pendingUpload.name}
                onChange={(e) =>
                  setPendingUpload((p) => (p ? { ...p, name: e.target.value } : p))
                }
                aria-label="Font display name"
                className="h-8 w-full rounded-md border border-[#cfe0d2] bg-white px-2.5 text-xs font-medium text-[#141816] focus:border-[#166534] focus:outline-none"
              />

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPendingUpload((p) => (p ? { ...p, categoryMode: 'existing' } : p))
                  }
                  className={`flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                    pendingUpload.categoryMode === 'existing'
                      ? 'bg-[#166534] text-white'
                      : 'border border-[#cfe0d2] bg-white text-[#415347]'
                  }`}
                >
                  Existing category
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingUpload((p) => (p ? { ...p, categoryMode: 'new' } : p))
                  }
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                    pendingUpload.categoryMode === 'new'
                      ? 'bg-[#166534] text-white'
                      : 'border border-[#cfe0d2] bg-white text-[#415347]'
                  }`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>New category</span>
                </button>
              </div>

              {pendingUpload.categoryMode === 'existing' ? (
                <select
                  aria-label="Choose font category"
                  value={pendingUpload.selectedCategory}
                  onChange={(e) =>
                    setPendingUpload((p) =>
                      p ? { ...p, selectedCategory: e.target.value } : p
                    )
                  }
                  className="h-8 w-full rounded-md border border-[#cfe0d2] bg-white px-2 text-xs text-[#141816] focus:border-[#166534] focus:outline-none"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={pendingUpload.customCategoryName}
                  onChange={(e) =>
                    setPendingUpload((p) =>
                      p ? { ...p, customCategoryName: e.target.value } : p
                    )
                  }
                  placeholder="e.g. Handwritten, Y2K, Experimental…"
                  aria-label="New category name"
                  className="h-8 w-full rounded-md border border-[#cfe0d2] bg-white px-2.5 text-xs text-[#141816] placeholder:text-[#8b948e] focus:border-[#166534] focus:outline-none"
                />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPendingUpload(null)}
                  className="h-8 flex-1 rounded-md border border-[#d4dad2] bg-white text-xs font-medium text-[#525b56] hover:bg-[#f2f4f0]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmUpload}
                  className="h-8 flex-1 rounded-md bg-[#166534] text-xs font-semibold text-white hover:bg-[#14532d]"
                >
                  Add font
                </button>
              </div>
            </div>
          )}

          {uploadError && (
            <p className="border-b border-[#f5d0d0] bg-[#fef2f2] px-3 py-2 text-[11px] font-medium text-[#991b1b]">
              {uploadError}
            </p>
          )}

          {/* Categorized list with bold, unmistakable sticky headers and live typeface previews */}
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {grouped.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[#6d7670]">
                No fonts match &ldquo;{query}&rdquo;
              </p>
            ) : (
              grouped.map((group) => (
                <div key={group.category}>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-y border-[#e3e7e1] bg-[#f1f4ef] px-3.5 py-2">
                    <span className="text-[11px] font-bold tracking-[0.04em] text-[#14532d]">
                      {group.category}
                    </span>
                    <span className="font-mono text-[10px] font-medium text-[#647068] tabular-nums">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="divide-y divide-[#f2f4f0]">
                    {group.items.map((font) => {
                      const isSelected = font.id === value;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onChange(font.id);
                            setOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors ${
                            isSelected
                              ? 'bg-[#eef5ef]'
                              : 'bg-white hover:bg-[#f6f8f5]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-[17px] leading-snug text-[#141816]"
                              style={{ fontFamily: font.family, fontWeight: font.weight }}
                            >
                              {previewWord}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6d7670]">
                              <span className="font-semibold text-[#3f4842]">{font.name}</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {font.isCustom ? 'Uploaded' : font.styleHint}
                              </span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {font.isCustom && onRemoveCustomFont && (
                              <span
                                role="button"
                                tabIndex={0}
                                aria-label={`Remove ${font.name}`}
                                onClick={(e) => handleRemove(e, font.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    handleRemove(e as unknown as React.MouseEvent, font.id);
                                  }
                                }}
                                className="rounded p-1 text-[#8b948e] hover:bg-[#fee2e2] hover:text-[#b91c1c]"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                            {isSelected && (
                              <Check className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer upload CTA */}
          <div className="border-t border-[#eaede8] bg-[#fafbf9] p-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#c7d1c6] bg-white text-[11px] font-semibold text-[#166534] transition-colors hover:border-[#166534] hover:bg-[#f2f7f3]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload your own font (.ttf, .otf, .woff2)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
