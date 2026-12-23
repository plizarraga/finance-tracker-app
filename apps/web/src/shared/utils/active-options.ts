type Item = { id: string; name: string; archived: boolean };

/** Ese `id` si se puede elegir; vacío si está archivado o no existe. */
export const activeId = (items: readonly Omit<Item, "name">[], id?: string | null): string =>
  items.find((item) => item.id === id && !item.archived)?.id ?? "";

/** Lo que se puede elegir. Lo archivado, solo si es lo que ya tenía (`current`). */
export const activeOptions = (items: readonly Item[], current?: string | null) =>
  items
    .filter(({ id, archived }) => !archived || id === current)
    .map(({ id, name, archived }) => ({
      value: id,
      label: archived ? `${name} (archivada)` : name,
    }));
