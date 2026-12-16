import React from 'react';

type VisibilityFilter = 'ALL' | 'PUBLIC' | 'PRIVATE';

type Props = {
  query: string;
  visibilityFilter: VisibilityFilter;
  onQueryChange: (value: string) => void;
  onVisibilityFilterChange: (value: VisibilityFilter) => void;
};

const CampusLinkGroupFilters: React.FC<Props> = ({
  query,
  visibilityFilter,
  onQueryChange,
  onVisibilityFilterChange,
}) => (
  <div className="grid gap-3 rounded-xl border border-[#E1E8E2] bg-white p-3 sm:grid-cols-[minmax(0,1fr)_190px] sm:items-center">
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#69766F]">Rechercher une communauté</span>
      <input
        value={query}
        onChange={event => onQueryChange(event.target.value)}
        type="search"
        placeholder="Nom, description ou établissement…"
        className="min-h-11 w-full rounded-lg border border-[#E1E8E2] bg-[#FFFFFF] px-3 text-xs outline-none focus:border-[#087F5B]"
      />
    </label>
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#69766F]">Type de communauté</span>
      <select
        value={visibilityFilter}
        onChange={event => onVisibilityFilterChange(event.target.value as VisibilityFilter)}
        className="min-h-11 w-full rounded-lg border border-[#E1E8E2] bg-white px-3 text-xs"
      >
        <option value="ALL">Toutes les communautés</option>
        <option value="PUBLIC">Publiques</option>
        <option value="PRIVATE">Privées</option>
      </select>
    </label>
  </div>
);

export default CampusLinkGroupFilters;
