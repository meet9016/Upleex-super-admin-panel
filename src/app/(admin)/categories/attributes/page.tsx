"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Plus, Trash2, X, Loader2, SlidersHorizontal, Layers, Tag, Sparkles } from "lucide-react";
import { MdSearch } from "react-icons/md";
import { toast } from "react-toastify";
import { ColDef } from "ag-grid-community";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import SearchableDropdown from "@/components/ui/SearchableDropdown";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import AgGridTable from "@/components/ui/AgGridTable";
import ActionButtons from "@/components/common/ActionButtons";
import CommonDeleteModal from "@/components/common/CommonDeleteModal";
import { api } from "@/utils/axiosInstance";
import endPointApi from "@/utils/endPointApi";
import { cn } from "@/lib/utils";

interface ItemTypeGroup {
  label: string;
  options: string[];
  draftOption?: string;
}

interface CustomAttributeDef {
  name: string;
  mode: "options" | "grouped";
  options: string[];
  item_types: ItemTypeGroup[];
  draftOption?: string;
}

interface SubCategoryItem {
  subcategory_id: string;
  subcategory_name: string;
  custom_attributes?: CustomAttributeDef[];
}

interface CategoryItem {
  categories_id: string;
  categories_name: string;
  image?: string;
  custom_attributes?: CustomAttributeDef[];
  subcategories?: SubCategoryItem[];
}

interface ConfiguredRow {
  id: string;
  targetType: "category" | "subcategory";
  targetId: string;
  categoryId: string;
  categoryName: string;
  subCategoryId: string;
  subCategoryName: string;
  attributes: CustomAttributeDef[];
}

const createEmptyAttribute = (): CustomAttributeDef => ({
  name: "",
  mode: "options",
  options: [],
  item_types: [],
  draftOption: "",
});

const parseTokens = (raw: string): string[] =>
  raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const mergeUnique = (existing: string[], incoming: string[]): string[] => {
  const seen = new Set(existing);
  const next = [...existing];
  incoming.forEach((v) => {
    if (!seen.has(v)) {
      seen.add(v);
      next.push(v);
    }
  });
  return next;
};

const PRESETS: { label: string; attribute: Omit<CustomAttributeDef, "draftOption"> }[] = [
  {
    label: "Volume (ml / L)",
    attribute: {
      name: "Volume (ml)",
      mode: "options",
      options: ["100 ml", "200 ml", "250 ml", "500 ml", "1 L"],
      item_types: [],
    },
  },
  {
    label: "Weight (g / kg)",
    attribute: {
      name: "Weight",
      mode: "options",
      options: ["100 g", "250 g", "500 g", "1 kg", "2 kg", "5 kg"],
      item_types: [],
    },
  },
  {
    label: "Clothing Sizes",
    attribute: {
      name: "Size",
      mode: "grouped",
      options: [],
      item_types: [
        { label: "T-Shirt", options: ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free Size"] },
        { label: "Shirt", options: ["XS", "S", "M", "L", "XL", "XXL", "3XL"] },
        { label: "Pants", options: ["28", "30", "32", "34", "36", "38", "40", "42"] },
      ],
    },
  },
  {
    label: "Storage",
    attribute: {
      name: "Storage",
      mode: "options",
      options: ["64 GB", "128 GB", "256 GB", "512 GB", "1 TB"],
      item_types: [],
    },
  },
  {
    label: "Color",
    attribute: {
      name: "Color",
      mode: "options",
      options: ["Black", "White", "Blue", "Red", "Silver", "Gold"],
      item_types: [],
    },
  },
];

const cloneAttributes = (attrs?: CustomAttributeDef[]): CustomAttributeDef[] => {
  if (!Array.isArray(attrs) || attrs.length === 0) return [];
  return attrs.map((a) => ({
    name: a.name || "",
    mode: a.mode === "grouped" ? "grouped" : "options",
    options: Array.isArray(a.options) ? [...a.options] : [],
    item_types: Array.isArray(a.item_types)
      ? a.item_types.map((it) => ({
          label: it.label || "",
          options: Array.isArray(it.options) ? [...it.options] : [],
          draftOption: "",
        }))
      : [],
    draftOption: "",
  }));
};

export default function CategoryAttributesPage() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [isFetching, setIsFetching] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState<string>("");
  const [attributes, setAttributes] = useState<CustomAttributeDef[]>([createEmptyAttribute()]);

  const [searchText, setSearchText] = useState("");
  const [rowToClear, setRowToClear] = useState<ConfiguredRow | null>(null);
  const [isClearing, setIsClearing] = useState(false);

  const fetchCategories = async () => {
    try {
      setIsFetching(true);
      const res = await api.get(endPointApi.getCategoryList, { params: { limit: 200 } });
      if (res?.data?.data) {
        setCategories(res.data.data);
      }
    } catch {
      toast.error("Failed to fetch categories");
    } finally {
      setIsFetching(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const selectedCategory = useMemo(
    () => categories.find((c) => String(c.categories_id) === String(selectedCategoryId)) || null,
    [categories, selectedCategoryId]
  );

  const subCategoryOptions = useMemo(() => {
    if (!selectedCategory) return [];
    const list = (selectedCategory.subcategories || []).map((s) => ({
      value: String(s.subcategory_id),
      label: s.subcategory_name,
    }));
    return [{ value: "", label: "All Subcategories (Category Default)" }, ...list];
  }, [selectedCategory]);

  // Sync editor attributes whenever target category/subcategory changes
  useEffect(() => {
    if (!selectedCategoryId || !selectedCategory) {
      setAttributes([createEmptyAttribute()]);
      return;
    }

    if (selectedSubCategoryId) {
      const sub = (selectedCategory.subcategories || []).find(
        (s) => String(s.subcategory_id) === String(selectedSubCategoryId)
      );
      const existing = cloneAttributes(sub?.custom_attributes);
      setAttributes(existing.length > 0 ? existing : [createEmptyAttribute()]);
    } else {
      const existing = cloneAttributes(selectedCategory.custom_attributes);
      setAttributes(existing.length > 0 ? existing : [createEmptyAttribute()]);
    }
  }, [selectedCategoryId, selectedSubCategoryId, selectedCategory]);

  const configuredRows = useMemo<ConfiguredRow[]>(() => {
    const rows: ConfiguredRow[] = [];
    categories.forEach((cat) => {
      if (Array.isArray(cat.custom_attributes) && cat.custom_attributes.length > 0) {
        rows.push({
          id: `cat-${cat.categories_id}`,
          targetType: "category",
          targetId: cat.categories_id,
          categoryId: cat.categories_id,
          categoryName: cat.categories_name,
          subCategoryId: "",
          subCategoryName: "All Subcategories (Default)",
          attributes: cat.custom_attributes,
        });
      }
      (cat.subcategories || []).forEach((sub) => {
        if (Array.isArray(sub.custom_attributes) && sub.custom_attributes.length > 0) {
          rows.push({
            id: `sub-${sub.subcategory_id}`,
            targetType: "subcategory",
            targetId: sub.subcategory_id,
            categoryId: cat.categories_id,
            categoryName: cat.categories_name,
            subCategoryId: sub.subcategory_id,
            subCategoryName: sub.subcategory_name,
            attributes: sub.custom_attributes,
          });
        }
      });
    });
    return rows;
  }, [categories]);

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return configuredRows;
    return configuredRows.filter(
      (r) =>
        r.categoryName.toLowerCase().includes(q) ||
        r.subCategoryName.toLowerCase().includes(q) ||
        r.attributes.some(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.options.some((o) => o.toLowerCase().includes(q)) ||
            a.item_types.some(
              (it) =>
                it.label.toLowerCase().includes(q) ||
                it.options.some((o) => o.toLowerCase().includes(q))
            )
        )
    );
  }, [configuredRows, searchText]);

  const updateAttributeAt = (idx: number, updater: (attr: CustomAttributeDef) => CustomAttributeDef) => {
    setAttributes((prev) => prev.map((item, i) => (i === idx ? updater(item) : item)));
  };

  const handleAddDirectOptions = (attrIdx: number) => {
    const attr = attributes[attrIdx];
    const tokens = parseTokens(attr?.draftOption || "");
    if (!tokens.length) return;
    updateAttributeAt(attrIdx, (a) => ({
      ...a,
      options: mergeUnique(a.options, tokens),
      draftOption: "",
    }));
  };

  const handleAddItemTypeOptions = (attrIdx: number, typeIdx: number) => {
    const itemType = attributes[attrIdx]?.item_types?.[typeIdx];
    const tokens = parseTokens(itemType?.draftOption || "");
    if (!tokens.length) return;
    updateAttributeAt(attrIdx, (a) => ({
      ...a,
      item_types: a.item_types.map((it, j) =>
        j === typeIdx
          ? { ...it, options: mergeUnique(it.options, tokens), draftOption: "" }
          : it
      ),
    }));
  };

  const handleApplyPreset = (preset: (typeof PRESETS)[number]) => {
    const cloned = cloneAttributes([preset.attribute])[0];
    setAttributes((prev) => {
      const hasOnlyBlank =
        prev.length === 1 &&
        !prev[0].name.trim() &&
        prev[0].options.length === 0 &&
        prev[0].item_types.length === 0;
      return hasOnlyBlank ? [cloned] : [...prev, cloned];
    });
  };

  const handleSave = async () => {
    if (!selectedCategoryId) {
      toast.error("Please select a category first");
      return;
    }

    // Auto-flush any un-submitted draft text in option inputs
    const normalized = attributes
      .map((attr) => {
        const name = attr.name.trim();
        if (!name) return null;

        if (attr.mode === "grouped") {
          const itemTypes = attr.item_types
            .map((it) => {
              const label = it.label.trim();
              const extra = parseTokens(it.draftOption || "");
              const options = mergeUnique(it.options, extra);
              if (!label || options.length === 0) return null;
              return { label, options };
            })
            .filter(Boolean) as { label: string; options: string[] }[];

          if (itemTypes.length === 0) return null;
          return { name, mode: "grouped" as const, options: [], item_types: itemTypes };
        }

        const extra = parseTokens(attr.draftOption || "");
        const options = mergeUnique(attr.options, extra);
        if (options.length === 0) return null;
        return { name, mode: "options" as const, options, item_types: [] };
      })
      .filter(Boolean);

    // Validate incomplete attributes that have a name but no options
    const incomplete = attributes.find((attr) => {
      if (!attr.name.trim()) return false;
      if (attr.mode === "grouped") {
        return !attr.item_types.some(
          (it) => it.label.trim() && mergeUnique(it.options, parseTokens(it.draftOption || "")).length > 0
        );
      }
      return mergeUnique(attr.options, parseTokens(attr.draftOption || "")).length === 0;
    });

    if (incomplete) {
      toast.error(`Please add at least one option for "${incomplete.name}"`);
      return;
    }

    const targetType = selectedSubCategoryId ? "subcategory" : "category";
    const targetId = selectedSubCategoryId || selectedCategoryId;

    setIsSaving(true);
    try {
      const res = await api.put(endPointApi.updateCategoryAttributes, {
        target_type: targetType,
        target_id: targetId,
        custom_attributes: normalized,
      });

      if (res?.data?.success) {
        toast.success(
          normalized.length > 0
            ? "Custom attributes saved successfully"
            : "Custom attributes cleared"
        );
        await fetchCategories();
      } else {
        toast.error(res?.data?.message || "Failed to save custom attributes");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Failed to save custom attributes");
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditRow = (row: ConfiguredRow) => {
    setSelectedCategoryId(row.categoryId);
    setSelectedSubCategoryId(row.subCategoryId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleConfirmClear = async () => {
    if (!rowToClear) return;
    setIsClearing(true);
    try {
      const res = await api.put(endPointApi.updateCategoryAttributes, {
        target_type: rowToClear.targetType,
        target_id: rowToClear.targetId,
        custom_attributes: [],
      });
      if (res?.data?.success) {
        toast.success("Custom attributes removed");
        if (
          selectedCategoryId === rowToClear.categoryId &&
          selectedSubCategoryId === rowToClear.subCategoryId
        ) {
          setAttributes([createEmptyAttribute()]);
        }
        setRowToClear(null);
        await fetchCategories();
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Failed to remove custom attributes");
    } finally {
      setIsClearing(false);
    }
  };

  const columnDefs: ColDef<ConfiguredRow>[] = [
    {
      field: "targetType",
      headerName: "Level",
      width: 125,
      cellClass: "ag-cell-with-border",
      cellRenderer: (params: { data: ConfiguredRow }) => (
        <span
          className={cn(
            "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold",
            params.data.targetType === "subcategory"
              ? "bg-blue-50 text-blue-700 border border-blue-200"
              : "bg-violet-50 text-violet-700 border border-violet-200"
          )}
        >
          {params.data.targetType === "subcategory" ? "Sub Category" : "Category"}
        </span>
      ),
    },
    {
      field: "categoryName",
      headerName: "Category",
      minWidth: 160,
      cellClass: "ag-cell-with-border",
      cellRenderer: (params: { data: ConfiguredRow }) => (
        <span className="font-semibold text-slate-900 text-sm">{params.data.categoryName}</span>
      ),
    },
    {
      field: "subCategoryName",
      headerName: "Sub Category",
      minWidth: 180,
      cellClass: "ag-cell-with-border",
      cellRenderer: (params: { data: ConfiguredRow }) => (
        <span className="text-sm text-slate-700">{params.data.subCategoryName}</span>
      ),
    },
    {
      field: "attributes",
      headerName: "Configured Attributes",
      flex: 1,
      minWidth: 280,
      autoHeight: true,
      wrapText: true,
      cellClass: "ag-cell-with-border",
      cellRenderer: (params: { data: ConfiguredRow }) => (
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {params.data.attributes.map((attr, idx) => {
            const detailText =
              attr.mode === "grouped"
                ? `${attr.item_types.length} item types`
                : attr.options.slice(0, 4).join(", ") +
                  (attr.options.length > 4 ? ` +${attr.options.length - 4}` : "");
            return (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5 text-xs"
              >
                <span className="font-semibold text-slate-800">{attr.name}:</span>
                <span className="text-slate-600">{detailText}</span>
              </span>
            );
          })}
        </div>
      ),
    },
    {
      headerName: "Action",
      width: 90,
      minWidth: 90,
      maxWidth: 90,
      pinned: "right",
      suppressHeaderMenuButton: true,
      sortable: false,
      filter: false,
      cellStyle: { display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" },
      cellRenderer: (params: { data: ConfiguredRow }) => (
        <ActionButtons
          onEdit={() => handleEditRow(params.data)}
          onDelete={() => setRowToClear(params.data)}
        />
      ),
    },
  ];

  const categoryHasDefaults =
    !!selectedCategory &&
    Array.isArray(selectedCategory.custom_attributes) &&
    selectedCategory.custom_attributes.length > 0;

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex flex-col gap-1">
        <h2 className="text-3xl font-bold tracking-tight text-slate-900">
          Category Custom Attributes
        </h2>
        <p className="text-sm text-slate-500">
          Configure category &amp; subcategory specific product attributes (e.g. Sizes for Fashion, Volume ml for Shampoo, Storage for Electronics).
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Attribute Builder */}
        <div className="lg:col-span-5">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 pt-5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-5 w-5 text-blue-600" />
                <div>
                  <CardTitle className="text-base">Manage Attributes</CardTitle>
                  <CardDescription className="text-xs">
                    Select a category and optionally a subcategory
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {/* Category Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Category <span className="text-red-500">*</span>
                </label>
                <SearchableDropdown
                  options={categories.map((cat) => ({
                    value: String(cat.categories_id),
                    label: cat.categories_name,
                    image: cat.image,
                  }))}
                  value={selectedCategoryId}
                  placeholder="Select category"
                  onChange={(val) => {
                    const v = Array.isArray(val) ? val[0] : val;
                    setSelectedCategoryId(v || "");
                    setSelectedSubCategoryId("");
                  }}
                  searchable
                  disabled={isFetching}
                />
              </div>

              {/* Subcategory Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Sub Category (Optional)
                </label>
                <SearchableDropdown
                  options={subCategoryOptions}
                  value={selectedSubCategoryId}
                  placeholder={
                    selectedCategoryId
                      ? "All Subcategories (Category Default)"
                      : "Select a category first"
                  }
                  onChange={(val) => {
                    const v = Array.isArray(val) ? val[0] : val;
                    setSelectedSubCategoryId(v || "");
                  }}
                  searchable
                  disabled={!selectedCategoryId}
                />
                {selectedSubCategoryId && categoryHasDefaults && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                    Category defaults exist. Adding attributes here will override them for this subcategory.
                  </p>
                )}
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>Quick Templates</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 border border-slate-200 transition-colors"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Attributes Builder */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Attributes ({attributes.length})
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs px-2.5"
                    onClick={() => setAttributes((prev) => [...prev, createEmptyAttribute()])}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Attribute
                  </Button>
                </div>

                {attributes.map((attr, attrIdx) => (
                  <div
                    key={attrIdx}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="flex items-start gap-2">
                      <div className="flex-1 space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600">
                          Attribute Name
                        </label>
                        <Input
                          placeholder="e.g. Volume (ml), Size, Weight, Color"
                          className="h-9 bg-white border-slate-200 text-sm"
                          value={attr.name}
                          onChange={(e) =>
                            updateAttributeAt(attrIdx, (a) => ({ ...a, name: e.target.value }))
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 mt-5 text-red-500 hover:text-red-600 hover:bg-red-50"
                        onClick={() =>
                          setAttributes((prev) =>
                            prev.length > 1
                              ? prev.filter((_, i) => i !== attrIdx)
                              : [createEmptyAttribute()]
                          )
                        }
                        title="Remove attribute"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    {/* Mode Toggle */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateAttributeAt(attrIdx, (a) => ({ ...a, mode: "options" }))
                        }
                        className={cn(
                          "flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5",
                          attr.mode === "options"
                            ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        )}
                      >
                        <Tag className="h-3.5 w-3.5" />
                        Direct Options
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateAttributeAt(attrIdx, (a) => ({
                            ...a,
                            mode: "grouped",
                            item_types:
                              a.item_types.length > 0
                                ? a.item_types
                                : [{ label: "", options: [], draftOption: "" }],
                          }))
                        }
                        className={cn(
                          "flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5",
                          attr.mode === "grouped"
                            ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        )}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        Grouped by Item Type
                      </button>
                    </div>

                    {/* Mode: Direct Options */}
                    {attr.mode === "options" && (
                      <div className="space-y-2">
                        <label className="text-[11px] font-semibold text-slate-600 block">
                          Options (type comma-separated or press Enter)
                        </label>
                        <div className="flex gap-1.5">
                          <Input
                            placeholder="e.g. 100 ml, 200 ml, 500 ml"
                            className="h-8 bg-white border-slate-200 text-xs flex-1"
                            value={attr.draftOption || ""}
                            onChange={(e) =>
                              updateAttributeAt(attrIdx, (a) => ({
                                ...a,
                                draftOption: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddDirectOptions(attrIdx);
                              }
                            }}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 text-xs"
                            onClick={() => handleAddDirectOptions(attrIdx)}
                          >
                            Add
                          </Button>
                        </div>

                        {attr.options.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {attr.options.map((opt, optIdx) => (
                              <span
                                key={optIdx}
                                className="inline-flex items-center gap-1 bg-white border border-blue-200 text-blue-700 rounded-md px-2 py-0.5 text-xs font-medium"
                              >
                                {opt}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateAttributeAt(attrIdx, (a) => ({
                                      ...a,
                                      options: a.options.filter((_, j) => j !== optIdx),
                                    }))
                                  }
                                  className="text-blue-400 hover:text-red-500"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Mode: Grouped by Item Type */}
                    {attr.mode === "grouped" && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-slate-600">
                            Item Types &amp; Options
                          </label>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px] px-2"
                            onClick={() =>
                              updateAttributeAt(attrIdx, (a) => ({
                                ...a,
                                item_types: [
                                  ...a.item_types,
                                  { label: "", options: [], draftOption: "" },
                                ],
                              }))
                            }
                          >
                            <Plus className="h-3 w-3 mr-1" /> Add Item Type
                          </Button>
                        </div>

                        {attr.item_types.map((itemType, typeIdx) => (
                          <div
                            key={typeIdx}
                            className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2"
                          >
                            <div className="flex items-center gap-1.5">
                              <Input
                                placeholder="Item Type (e.g. T-Shirt, Blazer, Bottle)"
                                className="h-8 bg-slate-50 border-slate-200 text-xs flex-1"
                                value={itemType.label}
                                onChange={(e) =>
                                  updateAttributeAt(attrIdx, (a) => ({
                                    ...a,
                                    item_types: a.item_types.map((it, j) =>
                                      j === typeIdx ? { ...it, label: e.target.value } : it
                                    ),
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-red-500 hover:bg-red-50"
                                onClick={() =>
                                  updateAttributeAt(attrIdx, (a) => ({
                                    ...a,
                                    item_types:
                                      a.item_types.length > 1
                                        ? a.item_types.filter((_, j) => j !== typeIdx)
                                        : [{ label: "", options: [], draftOption: "" }],
                                  }))
                                }
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>

                            <div className="flex gap-1.5">
                              <Input
                                placeholder="Options (e.g. S, M, L, XL)"
                                className="h-8 bg-slate-50 border-slate-200 text-xs flex-1"
                                value={itemType.draftOption || ""}
                                onChange={(e) =>
                                  updateAttributeAt(attrIdx, (a) => ({
                                    ...a,
                                    item_types: a.item_types.map((it, j) =>
                                      j === typeIdx ? { ...it, draftOption: e.target.value } : it
                                    ),
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddItemTypeOptions(attrIdx, typeIdx);
                                  }
                                }}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 px-2.5 text-xs"
                                onClick={() => handleAddItemTypeOptions(attrIdx, typeIdx)}
                              >
                                Add
                              </Button>
                            </div>

                            {itemType.options.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {itemType.options.map((opt, optIdx) => (
                                  <span
                                    key={optIdx}
                                    className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 text-slate-700 rounded px-2 py-0.5 text-[11px] font-medium"
                                  >
                                    {opt}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateAttributeAt(attrIdx, (a) => ({
                                          ...a,
                                          item_types: a.item_types.map((it, j) =>
                                            j === typeIdx
                                              ? {
                                                  ...it,
                                                  options: it.options.filter((_, k) => k !== optIdx),
                                                }
                                              : it
                                          ),
                                        }))
                                      }
                                      className="text-slate-400 hover:text-red-500"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !selectedCategoryId}
                  className="flex-1 btn-primary text-white"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...
                    </>
                  ) : (
                    "Save Attributes"
                  )}
                </Button>
                {selectedCategoryId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAttributes([createEmptyAttribute()])}
                    disabled={isSaving}
                  >
                    Clear Form
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Configured Attributes Table */}
        <div className="lg:col-span-7">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 pt-5 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Configured Category Attributes</CardTitle>
                  <CardDescription className="text-xs">
                    {configuredRows.length} configuration{configuredRows.length === 1 ? "" : "s"} active
                  </CardDescription>
                </div>
                <div className="relative w-full sm:w-64">
                  <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 h-4 w-4" />
                  <Input
                    placeholder="Search category, attribute..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    className="pl-9 h-9 text-sm bg-slate-50 border-slate-200"
                  />
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              <AgGridTable
                rowData={filteredRows}
                columns={columnDefs}
                loading={isFetching}
                showCheckboxes={false}
                gridHeight={520}
                noRowsMessage="No custom attributes configured yet. Select a category on the left to add attributes."
              />
            </CardContent>
          </Card>
        </div>
      </div>

      <CommonDeleteModal
        open={!!rowToClear}
        title="Remove Custom Attributes?"
        description={`This will remove all custom attributes configured for ${
          rowToClear?.targetType === "subcategory"
            ? `${rowToClear.categoryName} → ${rowToClear.subCategoryName}`
            : rowToClear?.categoryName
        }.`}
        isLoading={isClearing}
        onCancel={() => setRowToClear(null)}
        onConfirm={handleConfirmClear}
      />
    </div>
  );
}
